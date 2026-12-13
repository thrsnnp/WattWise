"""Read public rate columns only; no privileged database key required."""
import json
import os
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen

import numpy as np
import pandas as pd
from dotenv import load_dotenv

load_dotenv(Path(__file__).with_name('.env'))


def source():
    value = os.getenv('WATTWISE_RATE_SOURCE', 'csv').strip().lower()
    if value not in ('csv', 'supabase'):
        raise ValueError('Invalid WATTWISE_RATE_SOURCE')
    return value


def fetch_rates(configs):
    url = os.environ['SUPABASE_URL'].rstrip('/')
    key = os.environ['SUPABASE_ANON_KEY']
    if not url.startswith('https://') or not key:
        raise ValueError('Invalid database configuration')
    headers = {'apikey': key, 'Accept': 'application/json'}
    if key.count('.') == 2:
        headers['Authorization'] = 'Bearer ' + key
    rows = []
    # Page by the unique provider/month ordering; never assume a 1000-row limit.
    offset = 0
    while True:
        query = urlencode({'select': 'provider_id,rate_month,rate,reference_consumption_kwh,source_url,source_verified,source_file',
                           'order': 'provider_id.asc,rate_month.asc', 'limit': 200, 'offset': offset})
        req = Request(url + '/rest/v1/electricity_rates?' + query, headers=headers)
        with urlopen(req, timeout=15) as response:
            page = json.load(response)
        if not isinstance(page, list):
            raise ValueError('Invalid database response')
        if not page:
            break
        rows.extend(page)
        offset += len(page)
        if offset > 100000:
            raise ValueError('Unexpected dataset size')
    df = pd.DataFrame(rows)
    if df.empty or df.duplicated(['provider_id', 'rate_month']).any():
        raise ValueError('Empty or duplicate database records')
    result = {}
    for config in configs:
        subset = df.loc[df.provider_id == config['id']].copy()
        if subset.empty:
            raise ValueError('Missing provider dataset')
        subset['date'] = pd.to_datetime(subset.rate_month, format='%Y-%m-%d', errors='raise')
        if not (subset.date.dt.day == 1).all():
            raise ValueError('Invalid rate month')
        subset['rate'] = pd.to_numeric(subset.rate, errors='raise').astype(float)
        valid = subset.rate.dropna()
        if valid.empty or not (np.isfinite(valid).all() and (valid > 0).all() and (valid <= 1000).all()):
            raise ValueError('Invalid database rates')
        result[config['id']] = subset.sort_values('date').set_index('date').asfreq('MS')
    return result
