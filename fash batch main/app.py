import os
import random
from flask import Flask, jsonify, render_template, request

app = Flask(__name__)

# Path to the word list file in the same folder as app.py
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
WORD_LIST_FILE = os.path.join(BASE_DIR, "words.txt")

# 8 neighbouring directions: horizontal, vertical, and diagonal
DIRECTIONS = [
    (-1, -1), (-1, 0), (-1, 1),
    (0, -1),           (0, 1),
    (1, -1),  (1, 0),  (1, 1),
]

# English letter frequencies so random boards have realistic vowels and consonants
LETTERS = [
    "E", "T", "A", "O", "I", "N", "S", "H", "R", "D",
    "L", "C", "U", "M", "W", "F", "G", "Y", "P", "B",
    "V", "K", "J", "X", "Q", "Z",
]
WEIGHTS = [
    1270, 906, 817, 751, 697, 675, 633, 609, 599, 425,
    403, 278, 276, 241, 236, 223, 202, 197, 193, 149,
    98, 77, 15, 15, 10, 7,
]

MAX_GENERATE_ATTEMPTS = 200

# Loaded once when the server starts
WORDS = set()
PREFIXES = set()


def load_words(filepath):
    """Load valid 3-to-16 letter uppercase words into WORDS and PREFIXES sets."""
    words = set()
    prefixes = set()

    with open(filepath, "r", encoding="utf-8") as file:
        for line in file:
            word = line.strip().upper()
            if word.isascii() and word.isalpha() and 3 <= len(word) <= 16:
                words.add(word)
                # Store every prefix so DFS can stop exploring dead-end paths early
                for length in range(1, len(word) + 1):
                    prefixes.add(word[:length])

    return words, prefixes


def score_word(word):
    """Score a word by its length (minimum 3 letters)."""
    length = len(word)
    if length < 3:
        return 0
    if length == 3:
        return 100
    if length == 4:
        return 400
    if length == 5:
        return 800
    if length == 6:
        return 1400
    return 1800 + (length - 7) * 400


def normalize_grid(raw_grid):
    """Ensure the input is a clean 4x4 grid of single uppercase letters or ''."""
    if not isinstance(raw_grid, list) or len(raw_grid) != 4:
        return None

    clean_grid = []
    for row in raw_grid:
        if not isinstance(row, list) or len(row) != 4:
            return None
        clean_row = []
        for cell in row:
            letter = str(cell or "").strip().upper()
            if len(letter) == 1 and letter.isalpha():
                clean_row.append(letter)
            elif letter == "":
                clean_row.append("")
            else:
                return None
        clean_grid.append(clean_row)

    return clean_grid


def solve_board(grid):
    """
    Find all valid words in a 4x4 grid using recursive DFS from every cell.
    Returns deduplicated words sorted by score (highest first), then alphabetically.
    """
    found_paths = {}  # Maps unique word -> list of [row, col] coordinates
    visited = set()

    def dfs(row, col, current_word, current_path):
        # Record the word if it is valid and has not been found via another path
        if len(current_word) >= 3 and current_word in WORDS and current_word not in found_paths:
            found_paths[current_word] = list(current_path)

        # Explore all 8 neighbouring cells
        for dr, dc in DIRECTIONS:
            next_row = row + dr
            next_col = col + dc

            # Stay inside the 4x4 grid and never reuse a cell within the same word
            if not (0 <= next_row < 4 and 0 <= next_col < 4):
                continue
            if (next_row, next_col) in visited:
                continue

            next_letter = grid[next_row][next_col]
            if not next_letter:
                continue

            next_word = current_word + next_letter
            # Stop early if no accepted word starts with these letters
            if next_word not in PREFIXES:
                continue

            visited.add((next_row, next_col))
            current_path.append([next_row, next_col])
            dfs(next_row, next_col, next_word, current_path)
            current_path.pop()
            visited.remove((next_row, next_col))

    # Start a search from each of the 16 cells
    for r in range(4):
        for c in range(4):
            start_letter = grid[r][c]
            if not start_letter or start_letter not in PREFIXES:
                continue

            visited.add((r, c))
            dfs(r, c, start_letter, [[r, c]])
            visited.remove((r, c))

    # Build scored word list and sort by highest score first, then A-Z
    results = []
    total_score = 0
    for word, path in found_paths.items():
        points = score_word(word)
        total_score += points
        results.append({
            "word": word,
            "score": points,
            "path": path,
        })

    results.sort(key=lambda item: (-item["score"], item["word"]))

    return {
        "words": results,
        "word_count": len(results),
        "total_score": total_score,
    }


def make_random_board():
    """Create a 4x4 grid of letters weighted by English letter frequency."""
    chosen = random.choices(LETTERS, weights=WEIGHTS, k=16)
    return [chosen[i * 4 : (i + 1) * 4] for i in range(4)]


def generate_board(min_words=30):
    """
    Generate random 4x4 boards until one has at least `min_words` valid words.
    Stops after MAX_GENERATE_ATTEMPTS (200) so it never gets stuck.
    """
    best_board = None
    best_solved = None

    for attempt in range(1, MAX_GENERATE_ATTEMPTS + 1):
        board = make_random_board()
        solved = solve_board(board)

        if best_solved is None or solved["word_count"] > best_solved["word_count"]:
            best_board = board
            best_solved = solved

        if solved["word_count"] >= min_words:
            return {
                "grid": board,
                "attempts": attempt,
                "met_target": True,
                **solved,
            }

    return {
        "grid": best_board,
        "attempts": MAX_GENERATE_ATTEMPTS,
        "met_target": False,
        **best_solved,
    }


# Load the dictionary once when the Flask app starts
WORDS, PREFIXES = load_words(WORD_LIST_FILE)


@app.route("/", methods=["GET"])
def index():
    """Serve the main single-page web UI."""
    return render_template("index.html", dictionary_size=len(WORDS))


@app.route("/solve", methods=["POST"])
def solve():
    """Solve a user-submitted 4x4 letter grid."""
    data = request.get_json(silent=True) or {}
    grid = normalize_grid(data.get("grid"))
    if grid is None:
        return jsonify({"error": "Please provide a valid 4x4 grid of letters."}), 400

    solved = solve_board(grid)
    return jsonify(solved)


@app.route("/generate", methods=["POST"])
def generate():
    """Generate a new board meeting the requested minimum word count."""
    data = request.get_json(silent=True) or {}
    min_words = data.get("min_words", 30)

    if isinstance(min_words, bool) or not isinstance(min_words, int) or min_words < 1 or min_words > 500:
        return jsonify({"error": "Minimum words must be an integer between 1 and 500."}), 400

    result = generate_board(min_words)
    return jsonify(result)


if __name__ == "__main__":
    # Default to port 5050 to avoid macOS AirPlay Receiver using port 5000
    port = int(os.environ.get("PORT", 5050))
    print(f"Loaded {len(WORDS):,} words. Running at http://127.0.0.1:{port}")
    app.run(host="127.0.0.1", port=port, debug=False)
