# ∂ Calculus Arcade

**Answer right, unlock a game!**

Calculus Arcade is a calculus practice game that runs in the browser. Every correct
answer unlocks a **10-second mini-game**, and the points from the mini-games go on a
shared **Top 10 leaderboard**.

▶ **Play:** `https://<your-username>.github.io/<repo-name>/`

---

## How to play

1. Type your **name or player ID**. It's remembered on your device, and you can change it with *Change player*.
2. Choose:
   - **Topic:** Derivatives or Antiderivatives
   - **Level:** 1 to 4 (see the table below)
   - **Mini-game:** River Fishing or Fruit Cart
   - **Round length:** 5, 10 or 20 questions
3. Each question has 5 choices and **3 tries**. You can click a choice or press keys **1–5**.
   - ✅ **Correct:** you unlock 10 seconds of the mini-game.
   - ❌ **Out of tries:** you see the worked solution and move on with no game.
4. At the end of the round your score is saved and you see your rank.

### 🎣 River Fishing

The river flows and fish swim past. **Click (or tap) a fish** to hook it.

| Catch | Points |
|---|---|
| Minnow (small and quick) | +10 |
| Carp | +20 |
| Big Salmon (big and slow) | +50 |
| Golden Fish (rare and very fast) | +100 |
| Pufferfish | −30 |
| Old Boot (floats with the river) | −20 |

### 🛒 Fruit Cart

Fruit falls from the trees. Move your cart with **← →**, **A / D**, or the **◀ ▶** buttons.

| Item | Points |
|---|---|
| 🍎 🍊 🍌 🍇 Fruit | +10 |
| 🍓 🥭 🍉 Tasty fruit (glows) | +20, double points |
| 🌶️ Chili (burns and slows your cart) | −30 |

### Levels

| Level | Derivatives | Antiderivatives |
|---|---|---|
| 1 | Power rule, constants, sums, roots | Power rule, constants, sums, roots |
| 2 | Product & quotient rules, trig, eˣ, ln x | Trig, eˣ, 1/x and identities |
| 3 | Chain rule | u-substitution |
| 4 | Inverse trig, logarithmic & implicit differentiation | By parts, partial fractions, trig integrals |

There are 100 questions in each level, 800 in total, and every question comes with a worked solution.

---

## Leaderboard

- Each player's **best round** counts.
- 5, 10 and 20-question rounds each have **their own Top 10**.
- Names are matched ignoring upper/lower case, so `Tommy` and `tommy` are the same player.
- Scores are stored in a Google Sheet through a small Google Apps Script. See
  [LEADERBOARD-SETUP.md](LEADERBOARD-SETUP.md) for how to set it up and manage it.

> The leaderboard is for fun. Scores are sent from the browser, so a determined player could fake one.
> Please use a nickname or class ID rather than your full name.

---

## Files

| File | What it does |
|---|---|
| `index.html` | The game page |
| `game.css` | Styles |
| `game.js` | Quiz flow, player ID, summary screen |
| `minigames.js` | The two mini-games and sound effects |
| `leaderboard.js` | Sends scores and loads the Top 10 |
| `config.js` | The leaderboard web-app URL |
| `problems.js` | The question bank, with answers checked numerically |
| `apps-script/Code.gs` | Leaderboard backend; paste it into Google Apps Script |

There's no build step and nothing to install. It's plain HTML, CSS and JavaScript.

## Run it on your own computer

Open `index.html` in a browser. To use the online leaderboard while testing, serve the
folder instead of opening the file:

```
python -m http.server 8000
```

then go to <http://localhost:8000>.

## Put it online (GitHub Pages)

1. Upload the files above to a public GitHub repository.
2. Go to **Settings → Pages → Deploy from a branch**, pick **main** and **/ (root)**, then **Save**.
3. The game goes live at `https://<your-username>.github.io/<repo-name>/` after about a minute.
