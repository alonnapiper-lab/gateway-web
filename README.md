# gateway-web

The web version of Gateway, for iPhone (Safari) and other phones.
Open https://alonnapiper-lab.github.io/gateway-web/ and use Share › Add to Home Screen.

These are built files only. They are copied here from Gateway's Android build
(`gateway-web.zip` in each `build-N` release).

## Gas averages

`data/gas-averages.json` holds the newest official average price for regular
gas: Washington from the U.S. Energy Information Administration (weekly) and
Vancouver from Statistics Canada (monthly). The "Gas averages" workflow
updates it every Tuesday. Gateway shows these as a starting guess until
someone reports a station price.

When copying a new web build here, keep `README.md`, `.nojekyll`, `.github/`,
`tools/` and `data/`.
