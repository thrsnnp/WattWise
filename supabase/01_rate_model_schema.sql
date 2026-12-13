-- WattWise schema snapshot. Apply only to a new database with existing core tables and admin functions.

-- Do not run against the already configured production database.

BEGIN;

CREATE TABLE public.electricity_rates (
    id bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
    provider_id text NOT NULL,
    rate_month date NOT NULL,
    rate numeric(12,6),
    customer_class text DEFAULT 'Residential'::text NOT NULL,
    reference_consumption_kwh integer,
    unit text DEFAULT 'PHP/kWh'::text NOT NULL,
    source_file text,
    source_url text,
    source_verified boolean DEFAULT false NOT NULL,
    remarks text,
    created_by uuid,
    updated_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT electricity_rates_class_check CHECK ((customer_class = 'Residential'::text)),
    CONSTRAINT electricity_rates_consumption_check CHECK (((reference_consumption_kwh IS NULL) OR (reference_consumption_kwh > 0))),
    CONSTRAINT electricity_rates_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.profiles(id) ON DELETE SET NULL,
    CONSTRAINT electricity_rates_month_check CHECK ((EXTRACT(day FROM rate_month) = (1)::numeric)),
    CONSTRAINT electricity_rates_pkey PRIMARY KEY (id),
    CONSTRAINT electricity_rates_provider_id_fkey FOREIGN KEY (provider_id) REFERENCES public.electricity_providers(id) ON DELETE RESTRICT,
    CONSTRAINT electricity_rates_source_check CHECK (((source_url IS NULL) OR (source_url ~* '^https?://[^[:space:]]+$'::text))),
    CONSTRAINT electricity_rates_unique_month UNIQUE (provider_id, rate_month),
    CONSTRAINT electricity_rates_unit_check CHECK ((unit = 'PHP/kWh'::text)),
    CONSTRAINT electricity_rates_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES public.profiles(id) ON DELETE SET NULL,
    CONSTRAINT electricity_rates_value_check CHECK (((rate IS NULL) OR ((rate > (0)::numeric) AND (rate <= (1000)::numeric)))),
    CONSTRAINT electricity_rates_verified_check CHECK (((source_verified = false) OR ((rate IS NOT NULL) AND (source_url IS NOT NULL))))
);

ALTER TABLE public.electricity_rates ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.electricity_rates FROM PUBLIC, anon, authenticated, service_role;

GRANT TRUNCATE, REFERENCES, TRIGGER ON public.electricity_rates TO service_role;

CREATE TABLE public.forecast_model_versions (
    id bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
    provider_id text NOT NULL,
    version integer NOT NULL,
    selected_model text NOT NULL,
    dataset_fingerprint text NOT NULL,
    dataset_start date NOT NULL,
    dataset_end date NOT NULL,
    records integer NOT NULL,
    usable_samples integer NOT NULL,
    evaluation_records integer NOT NULL,
    baseline_mae double precision NOT NULL,
    selected_mae double precision NOT NULL,
    metrics jsonb NOT NULL,
    model_parameters jsonb,
    is_active boolean DEFAULT false NOT NULL,
    trained_by uuid,
    trained_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT forecast_model_versions_baseline_mae_check CHECK (((baseline_mae >= (0)::double precision) AND (baseline_mae < 'Infinity'::double precision))),
    CONSTRAINT forecast_model_versions_check CHECK (((usable_samples >= 0) AND (usable_samples <= records))),
    CONSTRAINT forecast_model_versions_check1 CHECK (((evaluation_records > 0) AND (evaluation_records <= usable_samples))),
    CONSTRAINT forecast_model_versions_check2 CHECK (((selected_mae >= (0)::double precision) AND (selected_mae <= baseline_mae))),
    CONSTRAINT forecast_model_versions_check3 CHECK ((dataset_end >= dataset_start)),
    CONSTRAINT forecast_model_versions_check4 CHECK ((((selected_model = 'Previous Month Baseline'::text) AND (model_parameters IS NULL) AND (selected_mae = baseline_mae)) OR ((selected_model <> 'Previous Month Baseline'::text) AND (model_parameters IS NOT NULL) AND (jsonb_typeof(model_parameters) = 'object'::text) AND (selected_mae < baseline_mae)))),
    CONSTRAINT forecast_model_versions_dataset_fingerprint_check CHECK ((dataset_fingerprint ~ '^[a-f0-9]{64}$'::text)),
    CONSTRAINT forecast_model_versions_metrics_check CHECK ((jsonb_typeof(metrics) = 'object'::text)),
    CONSTRAINT forecast_model_versions_pkey PRIMARY KEY (id),
    CONSTRAINT forecast_model_versions_provider_id_fkey FOREIGN KEY (provider_id) REFERENCES public.electricity_providers(id) ON DELETE RESTRICT,
    CONSTRAINT forecast_model_versions_provider_id_version_key UNIQUE (provider_id, version),
    CONSTRAINT forecast_model_versions_records_check CHECK ((records > 0)),
    CONSTRAINT forecast_model_versions_selected_model_check CHECK ((selected_model = ANY (ARRAY['Previous Month Baseline'::text, 'Random Forest'::text, 'Ridge Regression'::text, 'Rate Change Ridge Regression'::text]))),
    CONSTRAINT forecast_model_versions_trained_by_fkey FOREIGN KEY (trained_by) REFERENCES public.profiles(id) ON DELETE SET NULL,
    CONSTRAINT forecast_model_versions_version_check CHECK ((version > 0))
);

ALTER TABLE public.forecast_model_versions ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.forecast_model_versions FROM PUBLIC, anon, authenticated, service_role;

GRANT SELECT, REFERENCES, TRIGGER ON public.forecast_model_versions TO service_role;

GRANT SELECT ON public.forecast_model_versions TO authenticated;

CREATE INDEX forecast_model_history_idx ON public.forecast_model_versions USING btree (provider_id, version DESC);

CREATE UNIQUE INDEX forecast_one_active_model ON public.forecast_model_versions USING btree (provider_id) WHERE (is_active = true);

CREATE POLICY "Public can read electricity rates" ON public.electricity_rates FOR SELECT TO anon, authenticated USING (true);

CREATE POLICY "Admins can view model versions" ON public.forecast_model_versions FOR SELECT TO authenticated USING (public.is_admin());

GRANT SELECT (provider_id, rate_month, rate, customer_class, reference_consumption_kwh, unit, source_file, source_url, source_verified) ON public.electricity_rates TO anon, authenticated;

REVOKE ALL ON SEQUENCE public.electricity_rates_id_seq, public.forecast_model_versions_id_seq FROM PUBLIC, anon, authenticated, service_role;

COMMIT;
