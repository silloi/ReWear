# How the campus demo works

The mobile client talks to two services. Sharing uses the same origin as the website. Photo analysis uses a separately configured service. The local Node server implements only static hosting, availability and the exchange API.

```mermaid
flowchart LR
    A[Seller browser] -->|Create link| W[Exchange Worker]
    B[Buyer browser] -->|Reserve and confirm| W
    W --> R[(R2 listings)]
    A -->|Analyze photos| F[Flask service]
    F --> V[Vertex AI]
    F -->|Optional fallback| O[OpenAI]
    F -->|Brand and product code| S[Retailer lookup]
    F --> G[(Cloud Storage counters)]
```

## Interfaces

| Route | Purpose |
| --- | --- |
| GET /api/status | Check whether the event analysis service is available. |
| POST /api/scan | Analyze a front image and up to four optional views. The client limits the long edge to 1,280 pixels. |
| POST /api/item | Check a brand and product number or supported product path against the retailer. |
| POST /api/wardrobe | Detect pieces and bounding boxes for one outfit photo. The client crops the selected pieces. |
| POST /api/stylist | Suggest outfits from item descriptions, preferences and occasion. The server checks returned item references. |
| POST /api/exchange | Create, read, reserve, propose, revise, accept, confirm, cancel or remove a shared listing. |

The scan service uses Vertex AI first. A capacity error can trigger a second Google model. Eligible quota or billing errors can trigger the optional OpenAI fallback. The backup also has a hard end time. The event configuration limits analysis to 800 actions shared across scan, wardrobe and stylist. Search requests have a separate counter. Store matching can fail when a product is discontinued, a code is illegible or a page is unavailable.

UNIQLO and GU use direct Japanese product-page lookups. Supported H&M, MUJI, Gap and Zara references can use Tavily for discovery. Search uses product identifiers and store URLs. It receives no garment photos. Candidate references must pass store and code checks.

## Hosting your own instance

The event deployment is separate from this repository. The two-window local demo in the [README](../README.md#run-locally) is the quickest way to try the full reservation flow.

1. Serve the contents of `web/` at the root of an HTTPS site. Route `/api/exchange` to the exported Worker. Bind an R2 bucket as `BUCKET`. If the Worker serves static files too, bind those files as `ASSETS`.
2. Build the optional analysis service with `docker build -t rewear-api ./api`. It runs Gunicorn on port 8080. Set the exact frontend origin in `APP_ORIGIN`. Use a Google Cloud runtime identity with Vertex AI access and access to the two counter objects in your own private bucket.
3. Set the `rewear-scan-api` meta value in `web/index.html` to the HTTPS origin of the service, without a trailing slash. The browser sends analysis requests directly to that origin. For local testing, use an API that accepts `http://127.0.0.1:58461` as its frontend origin. Keep credentials on the server.
4. Select models available in your project in `api/garment.py` and `api/fallback.py`. Review the event deadlines before starting a separate trial. Inference and search can incur charges. Set a budget and deploy access controls appropriate for your audience.

| Server setting | Meaning |
| --- | --- |
| APP_ORIGIN | Allowed browser origin, including scheme and port when applicable |
| SCAN_PROJECT | Your Google Cloud project ID |
| QUOTA_BUCKET | Private Cloud Storage bucket name containing the counters `count` and `store-searches`. Missing counters are created on first use. |
| SCAN_EXPIRES | ISO 8601 deadline with time zone for primary inference and search |
| BACKUP_EXPIRES | ISO 8601 deadline with time zone for optional backup inference |
| OPENAI_API_KEY | Optional server secret for backup inference |
| TAVILY_API_KEY | Optional server secret for additional retailer discovery |

The service uses Google Application Default Credentials. An OpenAI key alone cannot run the service because all providers share the Google Cloud usage counter. The API processes photos in memory. Provider handling is subject to the service settings for the deployment.

## Exchange state

A listing starts as **Available**. The first successful reservation assigns the recipient. The recipient proposes a location, date and time. The seller may accept or request a revision. Both sides confirm separately. The final status depends on the listing mode and becomes **Sold**, **Exchanged** or **Given away**.

Each browser retains its own device key. The link carries a listing ID in the URL fragment. A revision number and conditional bucket writes prevent two clients from overwriting each other’s changes. An expired link stops granting access. An expired record is replaced on access, so configure storage lifecycle rules separately for time-based deletion.
