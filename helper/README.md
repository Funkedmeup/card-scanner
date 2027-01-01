# Shared price helper

Holds one PokeInvest key for everyone who uses the scanner, so nobody has to add their own.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/Funkedmeup/card-scanner/tree/main/helper)

1. Get a free key at https://www.pokeinvest.io/data-api/free
2. Tap the button, sign in to Cloudflare, and paste the key where it asks for `PI_KEY`.
3. Copy the address it gives you (it ends in `workers.dev`) and put it in `HELPER` at the top of `value.js`.

Never put the key itself in this repository. It is public.
