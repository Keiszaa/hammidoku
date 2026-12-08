# Hammidoku

A cute Zoodoku-style hamster puzzle made with plain HTML, CSS, and JavaScript. Each level uses one hamster picture for all placements; the picture rotates to a new one on the next level. Board sizes vary between 6×6, 8×8, and 10×10.

## Open it in VS Code

1. In VS Code, choose File → Open Folder and select this hammidoku folder.
2. Open index.html to see the code.
3. To play, double-click index.html in File Explorer, or use the VS Code Live Server extension and choose Open with Live Server. Live Server or the hosted page is the most reliable way to keep browser auto-saves.

There is no install step or build command. Choose the new-level arrow or finish a puzzle and choose Next hamster to create another endless level. Each new level randomly chooses Easy, Medium, or Hard; easier levels start with more highlighted boxes, while harder levels start with fewer.

## How to play

- Place one hamster in every row, column, and colored den without touching another hamster, even diagonally.
- Each colored den is connected and contains at least two squares, so no den appears as a one-square color.
- The board starts with no hamsters and no X marks. Empty squares are plain; one to three lavender start boxes show correct spots for the current puzzle.
- Click an empty square once to add or remove your own X mark; double-click to place or pick up a hamster. Placing a hamster never adds X marks automatically. Keyboard users can press X to mark and Enter to place.
- When a den has one hamster, its matching color chip gets a check mark and keeps its original color.
- The current puzzle, your X marks, hamster placements, level, and timer save automatically in this browser. Reopening the game on the same device and browser resumes it; another person gets their own separate saved game.
- Use Hint to place a correct hamster, Undo to reverse your last move, and Check my puzzle when you are ready.
- Arrow keys move between board squares.
- Each puzzle is generated with one solution based on its start boxes and the row, column, den, and no-touch rules.
- Your solved-puzzle count is saved in this browser.

## Share it online with GitHub Pages

This is a static game, so GitHub Pages can host it without a build step. Put the files from this folder in the root of a GitHub repository, then open that repository’s **Settings → Pages**. Under **Build and deployment**, choose **Deploy from a branch**, select the `main` branch and `/(root)`, and save. GitHub will provide a play link in the Pages section, usually `https://YOUR-USERNAME.github.io/hammidoku/`.

For a link that someone can open without signing in, the Pages site must be public. The photos in `assets/` are part of the game and will be published with it. Auto-save is stored separately in each person’s browser, so your friend starts their own puzzle progress.
