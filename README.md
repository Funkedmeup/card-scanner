# card-scanner

A phone web app that opens the camera, reads a Pokémon card and shows its current market price.

Open it at https://funkedmeup.github.io/card-scanner/

## Where prices come from

- Prices are requested from [TCGdex](https://tcgdex.dev), a free card database, each time a card is looked up.
- TCGdex passes on the TCGplayer market price in US dollars. This is the price shown whenever there is one.
- If TCGplayer has no price for a card, the app shows Cardmarket's European price.
- Prices are converted to Canadian dollars with the daily rate from [Frankfurter](https://frankfurter.dev).

**Scanning** is hands-free. The app finds the card in the square, flattens it, keeps only the printed ink, and compares every word it can read (name, attacks, rules, artist, number) with a built-in list. It shows a card only when it is certain.

**Make a listing** fills in a title, description, price and photo to share. It doesn't post anywhere by itself.

**Price check** compares sites and makes a picture to share. TCGplayer and Cardmarket fill in by themselves. eBay, Collectr and PriceCharting prices are typed in after opening the site, and are labelled as entered by hand.

Card reading happens on the phone with Tesseract. Saved cards stay on the phone.

Card names, text and pictures come from the [TCGdex cards database](https://github.com/tcgdex/cards-database) (MIT).
