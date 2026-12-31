# card-scanner

A phone web app that opens the camera, reads a Pokémon card and shows its current market price.

Open it at https://funkedmeup.github.io/card-scanner/

## Where prices come from

- Prices are requested from [TCGdex](https://tcgdex.dev), a free card database, each time a card is looked up.
- TCGdex passes on the TCGplayer market price in US dollars. This is the price shown whenever there is one.
- If TCGplayer has no price for a card, the app shows Cardmarket's European price.
- Prices are converted to Canadian dollars with the daily rate from [Frankfurter](https://frankfurter.dev).

**Scanning** is hands-free. The app finds the card in the square, flattens it, keeps only the printed ink, and compares every word it can read (name, attacks, rules, artist, number) with a built-in list. A card is added to the tray only when the app is certain, and the camera keeps going for the next one.

**Slabs**: the app also reads the grading label (PSA, BGS, CGC, TAG, SGC, ACE) and marks the card with its grade. If it can't read the grade for sure, it asks. Japanese cards aren't in the card list yet.

**Graded prices** come from [PokeInvest](https://www.pokeinvest.io) when you add your own free key on a graded card's page. The key stays on the phone and is sent only to PokeInvest. Without a key, type the price in.

**Reset** empties the tray in one tap, with Undo. My cards isn't touched. **Reset all** in My cards empties that list, after a second tap, also with Undo.

**Trade value** totals the tray at 70%, 75% (Dave's Price), 80% and 90% of market, or any other percent, and can save the cards with what you paid.

**Make a listing** fills in a title, description, price and photo to share. It doesn't post anywhere by itself.

**Price check** compares sites and makes a picture to share. TCGplayer and Cardmarket fill in by themselves. eBay, Collectr and PriceCharting prices are typed in after opening the site, and are labelled as entered by hand.

Card reading happens on the phone with Tesseract. Scanned and saved cards stay on the phone.

Card names, text and pictures come from the [TCGdex cards database](https://github.com/tcgdex/cards-database) (MIT).


The Frostyy name and logo belong to their owner.

## The number reader

`number.bin` holds a small network trained for this app to read the number printed in a card's bottom corner; `number.wasm` runs it (source in `tools/number.ts`). It was trained on drawn examples, not on card pictures. Numbers it reads are only accepted if such a card exists and the card's picture or name agrees.
