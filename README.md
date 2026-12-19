# ReWear

**Team WeWear · Global Builders Hackathon in Beppu · December 2026**

ReWear helps students sell, swap, or give away clothes on campus. Photograph a garment, check the listing and suggested price, then share a link with another student. Both students agree on a meeting place and confirm the handoff from their own phones.

**[Open ReWear](https://rewear-swap-d2.effervescentguide128.chatgpt.site/)** · [Watch on YouTube](https://youtube.com/shorts/G4YFUHhUkN4) · [Run locally](#run-locally) · [Architecture and deployment](docs/architecture.md)

## From a T-shirt to a campus handoff

Watch the 80-second silent demo below. The seller scans a black T-shirt and lists it for **¥350**. At **0:54**, the view switches to the buyer.

https://github.com/user-attachments/assets/937b1496-5409-4535-bcb6-b1b9ad532ae6

| Time | Action |
| --- | --- |
| [0:00](https://www.youtube.com/watch?v=G4YFUHhUkN4&t=0s) | The seller photographs both sides of a black graphic T-shirt on a Pixel 9 Pro. |
| [0:18](https://www.youtube.com/watch?v=G4YFUHhUkN4&t=18s) | ReWear analyzes both views, drafts a listing and reports visible condition at **85/100**. |
| [0:28](https://www.youtube.com/watch?v=G4YFUHhUkN4&t=28s) | The seller checks the **¥250–¥450** range, tries Swap, then lists for **¥350** and creates a link. |
| [0:54](https://www.youtube.com/watch?v=G4YFUHhUkN4&t=54s) | The buyer reserves the shirt and proposes **12:15 at the APU Library entrance**. |
| [1:06](https://www.youtube.com/watch?v=G4YFUHhUkN4&t=66s) | The seller accepts and confirms handoff. The buyer confirms receipt, and the listing changes to **Sold**. |

The first 54 seconds are a phone screen recording. The final 26 seconds show the same shirt, price and score in a local run of the exchange flow using two browser profiles. No payment was processed.

## Try the sample

The built-in cardigan lets you try the same flow without a camera or an API key.

| Start a scan | Review the estimate | Arrange pickup |
| :---: | :---: | :---: |
| <img src="docs/home.png" width="235" alt="ReWear mobile home with Scan your item and Choose a photo"> | <img src="docs/estimate.png" width="235" alt="Sample cardigan with a condition score, price range and editable purchase price"> | <img src="docs/pickup.png" width="235" alt="A student proposes meeting at the APU Library entrance at 12:15"> |

## How ReWear makes a suggestion

- **Garment scan.** One front photo is enough to start. Back, label, fabric and damage views add evidence. The seller can correct the result. A score of 90 or more requires both back and fabric photos. Unclear photos can trigger a retake.
- **Label evidence.** A printed production year and month allow ReWear to calculate the elapsed years and months. A season code alone cannot establish the month. The seller reports how long they actually wore the item separately.
- **Price.** ReWear uses the seller’s purchase amount when supplied, then a matched retail price, then a sample category price. The condition band determines a percentage range. The seller chooses the final amount.
- **Wardrobe and styling.** ReWear can detect up to six pieces in one outfit, let the student pick which to save, and suggest looks using saved clothes, occasion and available listings.
- **Pickup.** A private link connects two browsers. A handoff requires the owner and the recipient to confirm independently.

### Why ¥350?

The shirt scored 85, so ReWear applied the 20–35% band to a **sample T-shirt reference of ¥1,300**. That gives ¥260–¥455. Rounding each end to the nearest ¥50 gives ¥250–¥450. The midpoint is **¥350**. References under ¥1,000 use whole-yen rounding. These percentages are prototype pricing rules. They do not use completed resale transactions.

| Visible condition | Suggested share of reference price |
| --- | --- |
| 90–100 | 25–45% |
| 75–89 | 20–35% |
| 50–74 | 10–25% |
| 0–49 | 5–15% |

## Run locally

Use **Node.js 20 or later**. The local demo requires no npm dependency installation, account or API key.

```sh
git clone https://github.com/silloi/ReWear.git
cd ReWear
npm start
```

Open [http://127.0.0.1:58461](http://127.0.0.1:58461). Use this exact address for both windows.

1. Select **View sample · Demo**. Review the cardigan, try **Use what you paid**, then select **Confirm & list**.
2. Choose **Share with a student → Create link → Copy link**.
3. Open the link in a private window or a second browser profile on the same computer. Select **Reserve item**, choose a time and select **Propose handoff**.
4. Return to the seller’s window. Use **Refresh** if needed, then **Accept time & place → I handed it over**.
5. Return to the buyer’s window, refresh and select **I received it**. Both windows can now show **Sold**.

The local server keeps shared listings in memory until you stop it. The sample is explicitly labeled. The local preview starts with live AI disabled. Real photos never silently fall back to the sample.

## Event limits and privacy

The hosted prototype has a limited AI budget. The event configuration ends primary analysis and store search at **12:09 JST on December 20, 2026**. Optional backup analysis ends by **18:00 JST that day**. Availability can end earlier if quotas or the event project run out. The video and local walkthrough remain usable after the event.

- Drafts and wardrobe data are stored in the browser. A photo goes to the analysis service only after the user requests analysis.
- Creating a shared listing sends listing details and a smaller front photo. Anyone with the link can see the listing and request a reservation. Only the participating browsers can see the pickup plan. A link expires after 14 days.
- This prototype has no university identity verification, account recovery, integrated payments or delivery. Keep the original browser data until the exchange is complete.

## Tests

Run from the repository root with Node.js 20+ and Python 3.11+. The tests run without live model calls, cloud credentials or third-party Python packages.

```sh
npm test
python3 -B -m unittest discover -s tests
```

The tests cover exchange roles, stale updates, double confirmation, price and date evidence, product matching, quota limits and provider fallback.

## Code

| Path | Responsibility |
| --- | --- |
| [web/](web/) | Mobile HTML, CSS and JavaScript, image capture, draft editing, wardrobe and browser storage |
| [exchange-worker.mjs](exchange-worker.mjs) | Shared listing and pickup state machine backed by an R2 bucket |
| [api/](api/) | Flask service for image analysis, product references, wardrobe detection and styling |
| [server.mjs](server.mjs) | Loopback preview with an in-memory exchange store |
| [tests/](tests/) | Offline regression tests |

The public source snapshot follows the v20 frontend. Hosting addresses and cloud configuration are separated from the event deployment. Font licenses are included in [web/assets/fonts](web/assets/fonts/).
