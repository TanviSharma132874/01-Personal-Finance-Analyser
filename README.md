# Personal Finance Analyser

**Live demo:** <!-- LIVE_DEMO -->[https://01-personal-finance-analyser-wupr.vercel.app/](https://01-personal-finance-analyser-wupr.vercel.app/)<!-- /LIVE_DEMO -->

## Problem
Raw daily transaction logs are hard to read when you want quick answers about how much money came in, where everyday spending went, and how much was actually saved. Transfers and investments mixed into expense rows can also make regular spending look much higher than it really is.

This project turns personal transaction records into a clean, interactive Streamlit dashboard so you can filter by year or category, inspect spending patterns, and compare a planned monthly budget against past spending.

## Dataset
- **Source:** [Daily Transactions Dataset (Kaggle)](https://www.kaggle.com/datasets/prasad22/daily-transactions-dataset)
- **File used:** `data/cleaned_transactions.csv` (274 KB, 2,461 rows, 13 columns, 0 missing values)
- **Date range:** 1 January 2015 to 20 September 2018
- **Currency:** INR (₹) for all rows
- **Transaction types:** `Expense` (2,176 rows), `Transfer-Out` (160 rows), `Income` (125 rows)

## Approach
This folder contains an exploratory data analysis and budgeting dashboard (there is no machine learning model in this project).

1. Load `data/cleaned_transactions.csv` using a relative path and validate that the file and required columns exist.
2. Provide sidebar filters for **Year**, **Category (expense charts)**, and an option to **exclude transfers and savings from expenses** (enabled by default).
3. Exclude `Money Transfer`, `Investment`, and `Public Provident Fund` from everyday expense totals when that checkbox is checked, and keep `Transfer-Out` rows separate from both income and expenses.
4. Present results in four mobile-friendly tabs:
   - **Overview:** KPI cards (`Total Income`, `Total Expense`, `Net Savings`, `Savings %`) and plain-English takeaways.
   - **Data insights:** Interactive charts for Monthly Income vs Expense, Top 10 Expense Categories, Spending by Payment Mode, Spending by Day of Week, and a searchable transaction table.
   - **Try it:** A historical Budget & Spending Checker that compares a planned monthly budget for a chosen category (and optional payment mode) against the actual historical monthly average, median, and highest month.
   - **About the method:** Data source, column meanings, calculation rules, and limitations.

## Results
Across all years (`2015–2018`, with transfers and savings excluded from expenses):

| Metric | Value |
| --- | ---: |
| Total Income | ₹3,042,397 |
| Total Expense (everyday spending) | ₹989,004 |
| Total Expense (all `Expense` rows, unexcluded) | ₹1,957,391 |
| Net Savings (excluding transfers/savings) | ₹2,053,394 |
| Savings % | 67.5% |
| `Transfer-Out` total (separate, 160 rows) | ₹1,770,781 |

Year-by-year breakdown (excluding `Money Transfer`, `Investment`, and `Public Provident Fund`):

| Year | Income | Expense | Net Savings | Savings % |
| --- | ---: | ---: | ---: | ---: |
| 2015 | ₹596,354 | ₹170,074 | ₹426,280 | 71.5% |
| 2016 | ₹716,496 | ₹98,226 | ₹618,270 | 86.3% |
| 2017 | ₹946,411 | ₹442,575 | ₹503,836 | 53.2% |
| 2018 (through 20 Sep) | ₹783,136 | ₹278,128 | ₹505,008 | 64.5% |

Top 5 everyday expense categories (2015–2018):
1. **Transportation:** ₹169,054
2. **Household:** ₹161,646
3. **Subscription:** ₹114,588
4. **Food:** ₹96,403
5. **Other:** ₹87,025

Top 3 payment modes by everyday expense value:
1. **Saving Bank account 1:** ₹631,365
2. **Credit Card:** ₹195,254
3. **Cash:** ₹161,408

### Limitations
- **Incomplete final month:** The dataset ends on **20 September 2018**, so September 2018 and full-year 2018 totals are partial.
- **Single-dataset history:** The numbers reflect one personal INR transaction log and are not general benchmarks.
- **No forecasting model:** The **Try it** tab compares your budget against historical averages and medians instead of predicting future expenses.
- **Small raw folder:** Only the cleaned dataset (`data/cleaned_transactions.csv`) and pre-aggregated web summary (`web/data/summary.json`) are stored; no training notebooks are included.

## Screenshots
Add screenshots of the running app here after reviewing:
- `Overview` tab (KPI cards and key takeaways)
- `Data insights` tab (monthly trend, top categories, payment modes, day-of-week chart)
- `Try it` tab (budget comparison result and subcategory breakdown)
- Mobile-width view (optional)

## Folder Structure
```text
01_Personal_Finance_Analyser/
├── web/
│   ├── index.html      # Static web dashboard (Vercel)
│   ├── style.css       # Responsive light/dark styling
│   ├── script.js       # Filters, Chart.js charts & budget checker
│   └── data/
│       └── summary.json # Compact pre-aggregated JSON from cleaned_transactions.csv
├── vercel.json         # Serves web/ as a static site on Vercel
├── app.py              # Streamlit dashboard (Streamlit Community Cloud)
├── data/
│   └── cleaned_transactions.csv
├── requirements.txt
├── .gitignore
└── README.md
```

## How to Run

### Option 1: Static HTML/CSS/JS website (Vercel / local browser)
1. Clone the repository and enter the folder:
   ```bash
   git clone https://github.com/TanviSharma132874/01-Personal-Finance-Analyser.git
   cd 01-Personal-Finance-Analyser
   ```
2. Start a local server inside `web/`:
   ```bash
   python -m http.server 8000 --directory web
   ```
3. Open `http://localhost:8000` in your browser.

#### Deploying on Vercel
- Import `TanviSharma132874/01-Personal-Finance-Analyser` on Vercel.
- `vercel.json` sets `"outputDirectory": "web"` so Vercel serves `web/` as a static site and avoids `PYTHON_ENTRYPOINT_NOT_FOUND`.

### Option 2: Streamlit dashboard (Python)
1. Install Python **3.10** (recommended to match the tested environment).
2. Install dependencies:
   ```bash
   pip install -r requirements.txt
   ```
3. Run the Streamlit app:
   ```bash
   streamlit run app.py
   ```
4. Open the local URL shown in your terminal (usually `http://localhost:8501`).

#### Deploying on Streamlit Community Cloud
- Select **Python 3.10** in the advanced settings when deploying.
- Set the main file path to `app.py`.
- Keep `data/cleaned_transactions.csv` committed in GitHub (it is only 274 KB and is required by `app.py`).

## Tech Stack
- **Static Web UI:** HTML5, CSS3 (responsive light/dark mode), Vanilla JavaScript, Chart.js
- **Python Dashboard:** Python 3.10, Streamlit, Pandas, Plotly

## What I Learned
- Separating transfers and investments (`Money Transfer`, `Investment`, `Public Provident Fund`, and `Transfer-Out` rows) from everyday expenses gives a much clearer picture of real spending.
- Checking the final date of a time series matters—because the data stops on 20 Sep 2018, calling out the partial month prevents misleading comparisons.
- Handling missing files, empty selections, and invalid user inputs makes a dashboard easier to use and deploy safely.
