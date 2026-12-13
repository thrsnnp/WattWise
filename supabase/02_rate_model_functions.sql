BEGIN;

CREATE OR REPLACE FUNCTION public.activate_forecast_model(p_admin_id uuid, p_candidate jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE
    v_provider text;
    v_version integer;
    v_model_id bigint;
    v_selected text;
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM public.profiles p JOIN auth.users u ON u.id = p.id
        WHERE p.id = p_admin_id AND p.role = 'admin'
          AND u.email_confirmed_at IS NOT NULL
          AND (u.banned_until IS NULL OR u.banned_until <= now())
    ) THEN
        RAISE EXCEPTION 'Active administrator required' USING ERRCODE = '42501';
    END IF;
    IF p_candidate IS NULL OR p_candidate->>'status' IS DISTINCT FROM 'trained' THEN
        RAISE EXCEPTION 'Invalid training result';
    END IF;
    v_provider := p_candidate->>'provider_id';
    v_selected := p_candidate->>'selected_model';
    PERFORM 1 FROM public.electricity_providers WHERE id = v_provider FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Unknown electricity provider'; END IF;
    SELECT COALESCE(MAX(version), 0) + 1 INTO v_version
    FROM public.forecast_model_versions WHERE provider_id = v_provider;
    UPDATE public.forecast_model_versions SET is_active = false
    WHERE provider_id = v_provider AND is_active = true;
    INSERT INTO public.forecast_model_versions (
        provider_id, version, selected_model, dataset_fingerprint,
        dataset_start, dataset_end, records, usable_samples, evaluation_records,
        baseline_mae, selected_mae, metrics, model_parameters, is_active, trained_by
    ) VALUES (
        v_provider, v_version, v_selected, p_candidate->>'dataset_fingerprint',
        (p_candidate->>'dataset_start')::date, (p_candidate->>'dataset_end')::date,
        (p_candidate->>'records')::integer, (p_candidate->>'usable_samples')::integer,
        (p_candidate->>'evaluation_records')::integer,
        (p_candidate->>'baseline_mae')::double precision,
        (p_candidate->>'selected_mae')::double precision, p_candidate->'metrics',
        NULLIF(p_candidate->'model_parameters', 'null'::jsonb), true, p_admin_id
    ) RETURNING id INTO v_model_id;
    INSERT INTO public.admin_activity_logs (admin_id, action, target_user_id, details)
    VALUES (p_admin_id, 'MODEL_RETRAINED', NULL, jsonb_build_object(
        'provider_id', v_provider, 'model_version', v_version,
        'selected_model', v_selected, 'baseline_mae', p_candidate->'baseline_mae',
        'selected_mae', p_candidate->'selected_mae', 'dataset_end', p_candidate->'dataset_end',
        'improvement_percent', p_candidate->'metrics'->'improvement_percent'
    ));
    RETURN jsonb_build_object('success', true, 'model_id', v_model_id,
        'provider_id', v_provider, 'version', v_version, 'selected_model', v_selected);
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_save_electricity_rate(p_provider_id text, p_rate_month date, p_rate numeric, p_source_url text, p_source_verified boolean, p_reference_consumption_kwh integer DEFAULT NULL::integer, p_remarks text DEFAULT NULL::text, p_mode text DEFAULT 'add'::text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE
    v_provider_name text;
    v_old public.electricity_rates%ROWTYPE;
    v_new public.electricity_rates%ROWTYPE;
    v_action text;
BEGIN
    IF public.is_admin() IS NOT TRUE OR public.is_active_account() IS NOT TRUE THEN
        RAISE EXCEPTION 'Access denied: Active admin only' USING ERRCODE = '42501';
    END IF;
    IF p_mode IS NULL OR p_mode NOT IN ('add', 'edit') THEN
        RAISE EXCEPTION 'Invalid operation';
    END IF;
    SELECT name INTO v_provider_name FROM public.electricity_providers WHERE id = p_provider_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Unknown electricity provider'; END IF;
    IF p_rate_month IS NULL OR EXTRACT(DAY FROM p_rate_month) <> 1
       OR p_rate_month < DATE '1900-01-01'
       OR p_rate_month > date_trunc('month', now() AT TIME ZONE 'Asia/Manila')::date THEN
        RAISE EXCEPTION 'Invalid billing month';
    END IF;
    IF p_rate IS NULL OR p_rate <= 0 OR p_rate > 1000 OR round(p_rate, 6) <= 0 THEN
        RAISE EXCEPTION 'Invalid electricity rate';
    END IF;
    IF p_source_url IS NULL OR length(trim(p_source_url)) > 2048
       OR trim(p_source_url) !~* '^https?://[^[:space:]]+$' THEN
        RAISE EXCEPTION 'Provide a valid source URL';
    END IF;
    IF p_source_verified IS NOT TRUE THEN
        RAISE EXCEPTION 'Confirm that the published rate was verified';
    END IF;
    IF p_reference_consumption_kwh IS NOT NULL AND p_reference_consumption_kwh <= 0 THEN
        RAISE EXCEPTION 'Invalid reference consumption';
    END IF;
    IF length(p_remarks) > 1000 THEN RAISE EXCEPTION 'Remarks exceed 1000 characters'; END IF;
    SELECT * INTO v_old FROM public.electricity_rates
    WHERE provider_id = p_provider_id AND rate_month = p_rate_month FOR UPDATE;
    IF p_mode = 'add' THEN
        IF FOUND THEN RAISE EXCEPTION 'Monthly record already exists. Use Edit Rate.'; END IF;
        INSERT INTO public.electricity_rates (
            provider_id, rate_month, rate, customer_class, reference_consumption_kwh,
            unit, source_url, source_verified, remarks, created_by, updated_by
        ) VALUES (
            p_provider_id, p_rate_month, p_rate, 'Residential', p_reference_consumption_kwh,
            'PHP/kWh', trim(p_source_url), true, NULLIF(trim(p_remarks), ''), auth.uid(), auth.uid()
        ) RETURNING * INTO v_new;
        v_action := 'RATE_ADDED';
    ELSE
        IF NOT FOUND THEN RAISE EXCEPTION 'Monthly record not found'; END IF;
        UPDATE public.electricity_rates SET rate = p_rate, source_url = trim(p_source_url),
            source_verified = true, reference_consumption_kwh = p_reference_consumption_kwh,
            remarks = COALESCE(NULLIF(trim(p_remarks), ''), v_old.remarks),
            updated_by = auth.uid(), updated_at = now()
        WHERE id = v_old.id RETURNING * INTO v_new;
        v_action := 'RATE_UPDATED';
    END IF;
    INSERT INTO public.admin_activity_logs (admin_id, action, target_user_id, details)
    VALUES (auth.uid(), v_action, NULL, jsonb_build_object(
        'provider_id', p_provider_id, 'provider_name', v_provider_name,
        'rate_month', p_rate_month, 'old_rate', v_old.rate, 'new_rate', v_new.rate,
        'old_source_url', v_old.source_url, 'source_url', v_new.source_url,
        'old_source_verified', v_old.source_verified, 'source_verified', true,
        'old_reference_consumption_kwh', v_old.reference_consumption_kwh,
        'reference_consumption_kwh', v_new.reference_consumption_kwh,
        'old_remarks', v_old.remarks, 'remarks', v_new.remarks
    ));
    RETURN jsonb_build_object('success', true, 'action', v_action,
        'provider_id', v_new.provider_id, 'rate_month', v_new.rate_month,
        'rate', v_new.rate, 'source_verified', v_new.source_verified);
END;
$function$;

REVOKE ALL ON FUNCTION public.activate_forecast_model(uuid,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.activate_forecast_model(uuid,jsonb) TO service_role;
REVOKE ALL ON FUNCTION public.admin_save_electricity_rate(text,date,numeric,text,boolean,integer,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_save_electricity_rate(text,date,numeric,text,boolean,integer,text,text) TO authenticated;

COMMIT;
