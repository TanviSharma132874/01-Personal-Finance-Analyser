from pathlib import Path

import pandas as pd
import plotly.express as px
import streamlit as st

st.set_page_config(
    page_title='Personal Finance Analyser',
    page_icon='₹',
    layout='wide',
    initial_sidebar_state='auto',
)

# Subtle mobile-friendly spacing tweaks that respect light/dark themes
st.markdown(
    """
    <style>
        .block-container {
            padding-top: 1.5rem;
            padding-bottom: 2.5rem;
            max-width: 1200px;
        }
        [data-testid="stMetric"] {
            border: 1px solid rgba(128, 128, 128, 0.25);
            border-radius: 10px;
            padding: 0.75rem 1rem;
        }
        @media (max-width: 640px) {
            .block-container {
                padding-left: 1rem;
                padding-right: 1rem;
            }
            [data-testid="stMetricValue"] {
                font-size: 1.35rem;
            }
        }
    </style>
    """,
    unsafe_allow_html=True,
)

DATA_PATH = Path(__file__).parent / 'data' / 'cleaned_transactions.csv'
REQUIRED_COLUMNS = [
    'Date',
    'Mode',
    'Category',
    'Subcategory',
    'Note',
    'Amount',
    'Income/Expense',
    'Currency',
    'Year',
    'Month',
    'Month_name',
    'Day',
    'Day_Name',
]
NON_SPENDING = ['Money Transfer', 'Investment', 'Public Provident Fund']
DAY_ORDER = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']


@st.cache_data
def load_data(path: Path) -> pd.DataFrame:
    data = pd.read_csv(path, parse_dates=['Date'])
    return data


def monthly_sum(data: pd.DataFrame) -> pd.Series:
    if data.empty:
        return pd.Series(dtype=float)
    series = data.set_index('Date')['Amount']
    try:
        return series.resample('ME').sum()
    except ValueError:  # older pandas versions use 'M'
        return series.resample('M').sum()


def format_inr(value: float) -> str:
    return f"₹{value:,.0f}"


st.title('Personal Finance Analyser')
st.caption('Explore income, everyday spending, transfers, and savings from personal INR transaction records (2015–2018).')

# ---------- Safe data loading ----------
if not DATA_PATH.exists():
    st.error(
        'Data file not found. Make sure `cleaned_transactions.csv` is inside the `data/` folder '
        f'(expected path: `{DATA_PATH}`).'
    )
    st.stop()

try:
    df = load_data(DATA_PATH)
except Exception:
    st.error(
        'Could not read `data/cleaned_transactions.csv`. Please check that it is a valid CSV file '
        'with readable text and a valid `Date` column.'
    )
    st.stop()

if df.empty:
    st.warning('The data file is empty. Please add transaction rows to `data/cleaned_transactions.csv`.')
    st.stop()

missing_cols = [col for col in REQUIRED_COLUMNS if col not in df.columns]
if missing_cols:
    st.error(
        'The data file is missing expected columns: '
        + ', '.join(f'`{col}`' for col in missing_cols)
        + '. Please check the dataset format.'
    )
    st.stop()

# Ensure numeric Amount and valid Date rows
df = df.copy()
df['Amount'] = pd.to_numeric(df['Amount'], errors='coerce')
df['Date'] = pd.to_datetime(df['Date'], errors='coerce')
df = df.dropna(subset=['Date', 'Amount'])

if df.empty:
    st.error('No valid rows remain after checking dates and amounts in `cleaned_transactions.csv`.')
    st.stop()

# ---------- Sidebar filters ----------
st.sidebar.header('Filters')
years = sorted(df['Year'].dropna().astype(int).unique().tolist())
selected_years = st.sidebar.multiselect('Year', years, default=years)

categories = sorted(df['Category'].dropna().unique().tolist())
selected_categories = st.sidebar.multiselect(
    'Category (expense charts)',
    categories,
    default=categories,
)

exclude_savings = st.sidebar.checkbox(
    'Exclude transfers and savings from expenses',
    value=True,
    help='Removes Money Transfer, Investment, and Public Provident Fund from expense totals.',
)

filtered = df[df['Year'].isin(selected_years)]
if filtered.empty:
    st.warning('Please select at least one year in the sidebar to see the analysis.')
    st.stop()

income = filtered[filtered['Income/Expense'] == 'Income']
expense = filtered[filtered['Income/Expense'] == 'Expense']
if exclude_savings:
    expense = expense[~expense['Category'].isin(NON_SPENDING)]

exp_cat = expense[expense['Category'].isin(selected_categories)]
transfers = filtered[filtered['Income/Expense'] == 'Transfer-Out']

total_income = float(income['Amount'].sum())
total_expense = float(expense['Amount'].sum())
net = total_income - total_expense
savings_pct = (net / total_income * 100) if total_income > 0 else None

# ---------- Navigation tabs ----------
tab_overview, tab_insights, tab_try, tab_about = st.tabs(
    ['Overview', 'Data insights', 'Try it', 'About the method']
)

# ---------- TAB 1: Overview ----------
with tab_overview:
    st.markdown(
        'This dashboard turns raw daily transaction records into a simple summary of '
        '**how much came in**, **how much was spent**, and **how much was saved**.'
    )

    c1, c2, c3, c4 = st.columns(4)
    c1.metric('Total Income', format_inr(total_income))
    c2.metric('Total Expense', format_inr(total_expense))
    c3.metric('Net Savings', format_inr(net))
    c4.metric('Savings %', f'{savings_pct:.1f}%' if savings_pct is not None else 'N/A')

    date_min = filtered['Date'].min().strftime('%d %b %Y')
    date_max = filtered['Date'].max().strftime('%d %b %Y')
    expense_scope = (
        'excluding Money Transfer, Investment, and Public Provident Fund'
        if exclude_savings
        else 'including all Expense categories'
    )
    st.caption(
        f'Showing **{len(filtered):,}** transactions from **{date_min}** to **{date_max}** (INR). '
        f'Expenses are counted {expense_scope}.'
    )

    st.subheader('Key takeaways for your selection')
    takeaways = []

    if total_income > 0 and savings_pct is not None:
        takeaways.append(
            f'You kept **{savings_pct:.1f}%** of recorded income (**{format_inr(net)}** net after expenses).'
        )
    elif total_income == 0:
        takeaways.append('There are no `Income` entries in the selected year(s), so savings % is shown as N/A.')

    if not expense.empty:
        cat_totals = expense.groupby('Category')['Amount'].sum().sort_values(ascending=False)
        top_cat = cat_totals.index[0]
        top_cat_val = cat_totals.iloc[0]
        top_cat_share = (top_cat_val / total_expense * 100) if total_expense > 0 else 0
        takeaways.append(
            f'The largest expense category is **{top_cat}** at **{format_inr(top_cat_val)}** '
            f'({top_cat_share:.1f}% of expenses).'
        )

        mode_totals = expense.groupby('Mode')['Amount'].sum().sort_values(ascending=False)
        top_mode = mode_totals.index[0]
        top_mode_val = mode_totals.iloc[0]
        takeaways.append(
            f'The most-used payment mode by total value is **{top_mode}** (**{format_inr(top_mode_val)}**).'
        )

        monthly_exp = monthly_sum(expense)
        if not monthly_exp.empty:
            takeaways.append(
                f'Average monthly expense across active months is **{format_inr(monthly_exp.mean())}**.'
            )

    if not transfers.empty:
        takeaways.append(
            f'There are also **{len(transfers):,}** `Transfer-Out` entries totalling '
            f'**{format_inr(transfers["Amount"].sum())}** (not counted as regular expenses).'
        )

    if 2018 in selected_years:
        takeaways.append('Note: the dataset ends on **20 Sep 2018**, so September 2018 and the year 2018 are incomplete.')

    for item in takeaways:
        st.markdown(f'- {item}')

# ---------- TAB 2: Data insights ----------
with tab_insights:
    st.subheader('Monthly Income vs Expense')
    inc_monthly = monthly_sum(income)
    exp_monthly = monthly_sum(expense)
    trend = pd.DataFrame({'Income': inc_monthly, 'Expense': exp_monthly}).fillna(0)
    if trend.empty:
        st.info('No income or expense records available for the selected filters.')
    else:
        trend_plot = trend.reset_index().rename(columns={'Date': 'Month'})
        trend_long = trend_plot.melt(id_vars='Month', var_name='Type', value_name='Amount')
        fig_trend = px.line(
            trend_long,
            x='Month',
            y='Amount',
            color='Type',
            labels={'Amount': 'Amount (₹)', 'Month': 'Month'},
            color_discrete_map={'Income': '#2E8B57', 'Expense': '#D9534F'},
        )
        fig_trend.update_layout(
            margin=dict(l=10, r=10, t=20, b=10),
            legend=dict(orientation='h', yanchor='bottom', y=1.02, xanchor='right', x=1),
            hovermode='x unified',
        )
        st.plotly_chart(fig_trend, use_container_width=True)
    st.caption('Data ends on 20 Sep 2018, so the last month is incomplete.')

    col_left, col_right = st.columns(2)

    with col_left:
        st.subheader('Top 10 Expense Categories')
        if exp_cat.empty:
            st.info('No expenses match the selected year and category filters.')
        else:
            top_cats = (
                exp_cat.groupby('Category', as_index=False)['Amount']
                .sum()
                .sort_values('Amount', ascending=False)
                .head(10)
                .sort_values('Amount', ascending=True)
            )
            fig_cat = px.bar(
                top_cats,
                x='Amount',
                y='Category',
                orientation='h',
                labels={'Amount': 'Total Spend (₹)', 'Category': ''},
                color_discrete_sequence=['#4C78A8'],
            )
            fig_cat.update_layout(margin=dict(l=10, r=10, t=10, b=10), height=380)
            st.plotly_chart(fig_cat, use_container_width=True)

    with col_right:
        st.subheader('Spending by Payment Mode')
        if exp_cat.empty:
            st.info('No expenses match the selected year and category filters.')
        else:
            mode_df = (
                exp_cat.groupby('Mode', as_index=False)['Amount']
                .sum()
                .sort_values('Amount', ascending=True)
            )
            fig_mode = px.bar(
                mode_df,
                x='Amount',
                y='Mode',
                orientation='h',
                labels={'Amount': 'Total Spend (₹)', 'Mode': ''},
                color_discrete_sequence=['#59A14F'],
            )
            fig_mode.update_layout(margin=dict(l=10, r=10, t=10, b=10), height=380)
            st.plotly_chart(fig_mode, use_container_width=True)

    st.subheader('Spending by Day of Week')
    if exp_cat.empty:
        st.info('No expenses match the selected year and category filters.')
    else:
        dow_df = (
            exp_cat.groupby('Day_Name', as_index=False)['Amount']
            .sum()
        )
        dow_df['Day_Name'] = pd.Categorical(dow_df['Day_Name'], categories=DAY_ORDER, ordered=True)
        dow_df = dow_df.sort_values('Day_Name')
        fig_dow = px.bar(
            dow_df,
            x='Day_Name',
            y='Amount',
            labels={'Amount': 'Total Spend (₹)', 'Day_Name': ''},
            color_discrete_sequence=['#F28E2B'],
        )
        fig_dow.update_layout(margin=dict(l=10, r=10, t=10, b=10), height=320)
        st.plotly_chart(fig_dow, use_container_width=True)

    with st.expander('Browse filtered transactions'):
        search_text = st.text_input('Search Note or Subcategory (optional)', '')
        table_df = filtered[['Date', 'Income/Expense', 'Category', 'Subcategory', 'Mode', 'Note', 'Amount']].copy()
        if search_text.strip():
            query = search_text.strip().lower()
            mask = (
                table_df['Note'].astype(str).str.lower().str.contains(query, na=False)
                | table_df['Subcategory'].astype(str).str.lower().str.contains(query, na=False)
            )
            table_df = table_df[mask]
        table_df = table_df.sort_values('Date', ascending=False)
        st.caption(f'Showing {len(table_df):,} matching row(s).')
        st.dataframe(table_df, use_container_width=True, hide_index=True)

# ---------- TAB 3: Try it (historical budget checker) ----------
with tab_try:
    st.subheader('Budget & Spending Checker')
    st.markdown(
        'Pick a spending category and enter a planned monthly budget. '
        'This tool compares your budget against **actual historical monthly spending** '
        'in the dataset (no machine learning prediction is used).'
    )

    available_exp_cats = sorted(expense['Category'].dropna().unique().tolist())
    if not available_exp_cats:
        st.warning('No expense categories are available for the selected years.')
    else:
        default_idx = available_exp_cats.index('Food') if 'Food' in available_exp_cats else 0
        c_in1, c_in2, c_in3 = st.columns(3)
        with c_in1:
            chosen_cat = st.selectbox('Expense category', available_exp_cats, index=default_idx)
        with c_in2:
            modes_for_cat = sorted(expense[expense['Category'] == chosen_cat]['Mode'].dropna().unique().tolist())
            chosen_mode = st.selectbox('Payment mode', ['All modes'] + modes_for_cat)
        with c_in3:
            planned_budget = st.number_input(
                'Planned monthly budget (₹)',
                min_value=0.0,
                value=5000.0,
                step=500.0,
            )

        if planned_budget <= 0:
            st.warning('Please enter a budget greater than ₹0 to compare against past spending.')
        else:
            subset = expense[expense['Category'] == chosen_cat]
            if chosen_mode != 'All modes':
                subset = subset[subset['Mode'] == chosen_mode]

            monthly_vals = monthly_sum(subset)
            monthly_vals = monthly_vals[monthly_vals > 0]

            if monthly_vals.empty:
                st.info('No recorded expenses match this category and payment mode in the selected years.')
            else:
                hist_avg = float(monthly_vals.mean())
                hist_med = float(monthly_vals.median())
                hist_max = float(monthly_vals.max())
                max_month_label = monthly_vals.idxmax().strftime('%b %Y')
                active_months = len(monthly_vals)

                diff = planned_budget - hist_avg
                diff_pct = (diff / hist_avg * 100) if hist_avg > 0 else 0

                if planned_budget < hist_avg * 0.9:
                    st.success(
                        f'Your budget of **{format_inr(planned_budget)}** is **{format_inr(abs(diff))}** '
                        f'({abs(diff_pct):.1f}%) **below** the historical monthly average for **{chosen_cat}**.'
                    )
                elif planned_budget <= hist_avg * 1.1:
                    st.info(
                        f'Your budget of **{format_inr(planned_budget)}** is **close to** the historical '
                        f'monthly average (**{format_inr(hist_avg)}**) for **{chosen_cat}**.'
                    )
                else:
                    st.warning(
                        f'Your budget of **{format_inr(planned_budget)}** is **{format_inr(diff)}** '
                        f'({diff_pct:.1f}%) **above** the historical monthly average for **{chosen_cat}**.'
                    )

                m1, m2, m3, m4 = st.columns(4)
                m1.metric('Your Budget', format_inr(planned_budget))
                m2.metric('Monthly Avg', format_inr(hist_avg))
                m3.metric('Monthly Median', format_inr(hist_med))
                m4.metric(f'Highest ({max_month_label})', format_inr(hist_max))

                compare_df = pd.DataFrame(
                    {
                        'Measure': ['Your Budget', 'Monthly Avg', 'Monthly Median', 'Highest Month'],
                        'Amount': [planned_budget, hist_avg, hist_med, hist_max],
                    }
                )
                fig_cmp = px.bar(
                    compare_df,
                    x='Measure',
                    y='Amount',
                    color='Measure',
                    labels={'Amount': 'Amount (₹)', 'Measure': ''},
                    color_discrete_sequence=['#4C78A8', '#59A14F', '#72B7B2', '#E45756'],
                )
                fig_cmp.update_layout(showlegend=False, margin=dict(l=10, r=10, t=10, b=10), height=320)
                st.plotly_chart(fig_cmp, use_container_width=True)

                st.caption(
                    f'Calculated from **{len(subset):,}** transaction(s) across **{active_months}** active month(s) '
                    f'in the selected years. Note: Sep 2018 is partial if included.'
                )

                top_subs = (
                    subset.groupby('Subcategory', as_index=False)['Amount']
                    .sum()
                    .sort_values('Amount', ascending=False)
                    .head(5)
                )
                if not top_subs.empty:
                    st.markdown(f'**Top subcategories in {chosen_cat}**')
                    top_subs['Share %'] = (top_subs['Amount'] / top_subs['Amount'].sum() * 100).round(1)
                    top_subs['Amount (₹)'] = top_subs['Amount'].map(format_inr)
                    st.dataframe(
                        top_subs[['Subcategory', 'Amount (₹)', 'Share %']],
                        use_container_width=True,
                        hide_index=True,
                    )

# ---------- TAB 4: About the method ----------
with tab_about:
    st.subheader('About the dataset and method')
    st.markdown(
        '- **Source:** [Daily Transactions Dataset (Kaggle)](https://www.kaggle.com/datasets/prasad22/daily-transactions-dataset)\n'
        '- **File used:** `data/cleaned_transactions.csv` (2,461 rows, 13 columns, 0 missing values)\n'
        '- **Date range:** 1 January 2015 to 20 September 2018\n'
        '- **Currency:** INR (₹) for all rows\n'
        '- **ML status:** This project is an exploratory data analysis and budgeting dashboard. '
        'No machine learning model is trained or used in this app.'
    )

    st.markdown('### How totals are calculated')
    st.markdown(
        '- **Total Income:** Sum of `Amount` where `Income/Expense` is `Income` (125 rows overall).\n'
        '- **Total Expense:** Sum of `Amount` where `Income/Expense` is `Expense` (2,176 rows overall). '
        'When **Exclude transfers and savings from expenses** is checked (default), '
        'three categories are removed so savings and transfers do not inflate everyday spending:\n'
        '  - `Money Transfer`\n'
        '  - `Investment`\n'
        '  - `Public Provident Fund`\n'
        '- **Transfer-Out rows:** Recorded separately (160 rows overall) and excluded from both income and expenses.\n'
        '- **Net Savings:** `Total Income - Total Expense`\n'
        '- **Savings %:** `(Net Savings / Total Income) × 100` (shown as `N/A` when Total Income is ₹0).'
    )

    st.markdown('### Columns in `cleaned_transactions.csv`')
    col_info = pd.DataFrame(
        [
            ('Date', 'Date and time of the transaction'),
            ('Mode', 'Payment method or account (e.g. Cash, Credit Card, Saving Bank account 1)'),
            ('Category', 'Broad group such as Food, Transportation, Household, or Salary'),
            ('Subcategory', 'More specific label inside the category'),
            ('Note', 'Short description of the entry'),
            ('Amount', 'Transaction value in INR'),
            ('Income/Expense', 'Transaction type: Income, Expense, or Transfer-Out'),
            ('Currency', 'Currency code (INR for all rows)'),
            ('Year / Month / Month_name', 'Calendar year and month extracted from Date'),
            ('Day / Day_Name', 'Day of month and weekday name extracted from Date'),
        ],
        columns=['Column', 'Meaning'],
    )
    st.dataframe(col_info, use_container_width=True, hide_index=True)

    st.markdown('### Limitations')
    st.markdown(
        '- **Incomplete final month:** Records stop on **20 Sep 2018**, so September 2018 and full-year 2018 totals are partial.\n'
        '- **Single-household history:** Spending patterns reflect one dataset and should not be treated as universal benchmarks.\n'
        '- **No forecasting model:** The **Try it** tab compares your budget to past monthly averages rather than predicting future costs.'
    )
