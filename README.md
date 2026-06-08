# Pit Stop Panic

Pit Stop Panic is a fast browser game about pushing as many cars through oil changes as possible before the shift timer expires.

## Gameplay

- Service each car in order: drain, filter, fill, check.
- Hold Fill and release near the target zone before running the quality check.
- Clean spills before they block a bay.
- Build streaks for score multipliers and perfect-service bonuses.
- Choose upgrades every five completed cars.

## Run Locally

Open `index.html` in a browser, or serve the folder:

```sh
python3 -m http.server 4173
```

Then visit `http://localhost:4173`.

## Validation

```sh
node --check src/game.js
```
