# Package barcode scanning

Fennel uses the same open-source ZXing decoder as NutriTrace’s default web scanner. Its React camera, image selection, retail lookup, label review, and diary storage are implemented in this repository.

| Upstream | Inspected implementation | Use in Fennel |
| --- | --- | --- |
| [NutriTrace](https://github.com/TraceApps/nutritrace/blob/888c9664cd3a0222a9449cff506264097a2ae9b2/src/components/foods/BarcodeScanner.svelte) | The AGPL-3.0 web app loads its default ZXing engine on demand and also supports html5-qrcode and Quagga2. | Fennel imports the same underlying ZXing dependency from npm. The SHA-256 digest of NutriTrace’s vendored `public/vendor/zxing.min.js` and the npm 0.21.3 UMD bundle is `d7cc8f69dd70bdcf3ac00c9ae572bf2acb9f4132ba379c72df842e4db918652d`. |
| [Dietry](https://github.com/tcriess/dietry/blob/289d959ba4317c893738892e969520d8aaca3016/lib/widgets/barcode_scanner_sheet.dart) | The MIT-licensed Flutter scanner uses `mobile_scanner`, limits scans to retail EAN/UPC formats, and disposes its controller. | Fennel applies the same retail-format selection and provides manual number entry, with independently written React and TypeScript. |
| [ZXing JS](https://github.com/zxing-js/library) | Multi-format reader and luminance/binarization routines from `@zxing/library@0.21.3`. The package metadata identifies MIT. The distributed LICENSE and decoder source carry Apache License 2.0 notices. | The installed npm package retains its distributed license. A copy of that license is included in the [scanner notices](public/licenses/zxing-LICENSE.txt). |

The scanner decodes camera frames and selected images on the device. It accepts EAN-8, EAN-13, UPC-A and UPC-E, verifies the check digit and expands compressed UPC-E for lookup. The app first checks the signed-in user's diary for the exact GTIN, then sends the product number to the food lookup route. A missing match opens a path to review a photographed label or enter nutrition manually. A save records the barcode with the food so the next scan can reuse it.

The automated test renders a known EAN-13 as pixels using its guard, parity and digit patterns and exercises the bundled decoder. It also verifies that a QR symbol containing the same digits is ignored, and that camera tracks acquired before and after cancellation are released.
