# Local QR encoder

`qrcode-generator-2.0.4.mjs` is the **unmodified** ES module from
Kazuhiko Arase's `qrcode-generator`, pinned tag **js2.0.4**:

```text
https://raw.githubusercontent.com/kazuhikoarase/qrcode-generator/js2.0.4/js/dist/qrcode.mjs
SHA-256 ea91d7118a5395289170da848b7c6758b996163bfbccf312591ab65a4911b7c0
```

MIT license: `qrcode-generator-LICENSE.txt`, copied from the same tag:

```text
https://raw.githubusercontent.com/kazuhikoarase/qrcode-generator/js2.0.4/LICENSE
SHA-256 3a850fa5f08101db6f40676c2786e10bd2cd5fff7b12ffdf1e0c434d4e49d90c
```

`../join-qr.js` renders its actual QR modules to SVG with a four-module white
quiet zone and M error correction. No logo covers the code. Only one of three
fixed public same-origin joining URLs can be encoded. No external QR API,
credentials, PII or role-granting token is used. Independent decoding is a
separate acceptance gate; a visually plausible matrix alone is not proof.
