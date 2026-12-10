-- Functions, triggers, and views from authentication.sql.

SET LOCAL ROLE ple_private_owner;

CREATE FUNCTION ple_private.enforce_account_authentication_email_role()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, ple_private
AS $$
DECLARE v_role text;
BEGIN
    SELECT user_role INTO v_role FROM ple_private.account WHERE account_id = NEW.account_id;
    IF v_role NOT IN ('student', 'instructor') THEN
        RAISE EXCEPTION USING ERRCODE = '23514',
            MESSAGE = 'Authentication Email requires a Student or Instructor Account';
    END IF;
    IF v_role = 'student'
       AND NEW.normalized_email !~ '^[^@[:space:]]+@([a-z0-9-]+\.)+edu$' THEN
        RAISE EXCEPTION USING ERRCODE = '23514',
            MESSAGE = 'Student Authentication Email must be institutional';
    END IF;
    IF TG_OP = 'UPDATE' AND (NEW.account_id IS DISTINCT FROM OLD.account_id OR v_role <> 'instructor') THEN
        RAISE EXCEPTION USING ERRCODE = '23514',
            MESSAGE = 'Student Authentication Email is immutable';
    END IF;
    RETURN NEW;
END
$$;

CREATE TRIGGER account_authentication_email_role_is_enforced
BEFORE INSERT OR UPDATE ON ple_private.account_authentication_email
FOR EACH ROW EXECUTE FUNCTION ple_private.enforce_account_authentication_email_role();

CREATE FUNCTION ple_private.reject_authenticated_session_identity_change()
RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, ple_private
AS $$
BEGIN
    IF NEW.session_id IS DISTINCT FROM OLD.session_id OR NEW.account_id IS DISTINCT FROM OLD.account_id
       OR NEW.user_role IS DISTINCT FROM OLD.user_role OR NEW.token_hash IS DISTINCT FROM OLD.token_hash
       OR NEW.created_at IS DISTINCT FROM OLD.created_at OR NEW.expires_at IS DISTINCT FROM OLD.expires_at
       OR (OLD.revoked_at IS NOT NULL AND NEW.revoked_at IS DISTINCT FROM OLD.revoked_at) THEN
        RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'Session identity is immutable';
    END IF;
    RETURN NEW;
END
$$;

CREATE TRIGGER authenticated_session_identity_is_immutable
BEFORE UPDATE ON ple_private.authenticated_session
FOR EACH ROW EXECUTE FUNCTION ple_private.reject_authenticated_session_identity_change();

CREATE FUNCTION ple_private.revoke_sessions_after_account_deactivation_or_closure()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, ple_private
AS $$
BEGIN
    IF NEW.state IN ('deactivated', 'closed') THEN
        UPDATE ple_private.authenticated_session SET revoked_at = pg_catalog.transaction_timestamp()
        WHERE account_id = NEW.account_id AND revoked_at IS NULL;
    END IF;
    RETURN NEW;
END
$$;

CREATE TRIGGER account_deactivation_or_closure_revokes_sessions
AFTER INSERT ON ple_private.account_state_event
FOR EACH ROW EXECUTE FUNCTION ple_private.revoke_sessions_after_account_deactivation_or_closure();

CREATE FUNCTION ple_private.resolve_active_authenticated_session(p_token_hash bytea)
RETURNS TABLE (account_id text, session_id uuid, user_role text, token_hash bytea,
               created_at timestamp with time zone, expires_at timestamp with time zone)
LANGUAGE sql SECURITY DEFINER
SET search_path = pg_catalog, ple_private
AS $$
    SELECT session.account_id, session.session_id, session.user_role, session.token_hash,
           session.created_at, session.expires_at
    FROM ple_private.authenticated_session AS session
    JOIN LATERAL (
        SELECT event.state FROM ple_private.account_state_event AS event
         WHERE event.account_id = session.account_id
         ORDER BY event.occurred_at DESC, event.event_id DESC LIMIT 1
    ) AS account_state ON account_state.state = 'active'
    WHERE session.token_hash = p_token_hash AND pg_catalog.octet_length(p_token_hash) = 32
      AND session.revoked_at IS NULL AND session.expires_at > pg_catalog.clock_timestamp()
$$;

CREATE FUNCTION ple_private.create_authenticated_session(
    p_session_id uuid, p_account_id text, p_token_hash bytea, p_lifetime_seconds bigint
)
RETURNS TABLE (session_id uuid, token_hash bytea, account_id text, user_role text,
               created_at timestamp with time zone, expires_at timestamp with time zone)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, ple_private, ple_data
AS $$
DECLARE v_role text; v_now timestamptz := pg_catalog.transaction_timestamp();
BEGIN
    IF p_session_id IS NULL OR p_account_id IS NULL OR pg_catalog.octet_length(p_token_hash) <> 32
       OR p_lifetime_seconds NOT BETWEEN 1 AND 31536000 THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid authenticated session input';
    END IF;
    SELECT account.user_role INTO v_role FROM ple_private.account AS account
    JOIN LATERAL (
        SELECT event.state FROM ple_private.account_state_event AS event
         WHERE event.account_id = account.account_id
         ORDER BY event.occurred_at DESC, event.event_id DESC LIMIT 1
    ) AS state ON state.state = 'active' WHERE account.account_id = p_account_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION USING ERRCODE = '23503', MESSAGE = 'Active Account required for a session';
    END IF;
    -- ASVS 2.3.1 and 6.3.4: every primary-authentication path must leave
    -- Sysadmin session creation to the one-use, browser-bound TOTP transition.
    IF v_role = 'sysadmin' THEN
        RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Sysadmin TOTP completion required for a session';
    END IF;
    RETURN QUERY INSERT INTO ple_private.authenticated_session (
        session_id, account_id, user_role, token_hash, created_at, expires_at
    ) VALUES (p_session_id, p_account_id, v_role::ple_data.user_role, p_token_hash, v_now,
              v_now + p_lifetime_seconds * interval '1 second')
    RETURNING authenticated_session.session_id, authenticated_session.token_hash,
              authenticated_session.account_id::text, authenticated_session.user_role::text,
              authenticated_session.created_at, authenticated_session.expires_at;
END
$$;

CREATE FUNCTION ple_private.revoke_authenticated_session(p_token_hash bytea)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, ple_private
AS $$
BEGIN
    IF pg_catalog.octet_length(p_token_hash) <> 32 THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid authenticated session hash';
    END IF;
    UPDATE ple_private.authenticated_session SET revoked_at = pg_catalog.transaction_timestamp()
    WHERE token_hash = p_token_hash AND revoked_at IS NULL;
END
$$;

CREATE FUNCTION ple_private.consume_email_authentication_challenge(
    p_challenge_id uuid, p_proof_hash bytea, p_browser_binding_hash bytea
)
RETURNS TABLE (account_id text, user_role text)
LANGUAGE sql SECURITY DEFINER
SET search_path = pg_catalog, ple_private
AS $$
    WITH consumed AS (
        UPDATE ple_private.email_authentication_challenge SET consumed_at = pg_catalog.transaction_timestamp()
        WHERE challenge_id = p_challenge_id AND token_hash = p_proof_hash
          AND browser_binding_hash = p_browser_binding_hash AND consumed_at IS NULL
          AND expires_at > pg_catalog.clock_timestamp()
          AND pg_catalog.octet_length(p_proof_hash) = 32
          AND pg_catalog.octet_length(p_browser_binding_hash) = 32
        RETURNING target_account_id
    ) SELECT account.account_id, account.user_role FROM consumed
      JOIN ple_private.account AS account ON account.account_id = consumed.target_account_id
       AND account.user_role IN ('student', 'instructor')
$$;

-- Starts one normal email-code sign-in ceremony.  The route deliberately
-- treats a NULL result exactly like successful delivery so it cannot reveal
-- whether an address belongs to an active Account.
CREATE FUNCTION ple_private.prepare_email_authentication_challenge(
    p_normalized_email text
)
RETURNS TABLE (delivery_email text, eligible boolean) LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, ple_private, ple_data
AS $$
DECLARE
    v_now timestamptz := pg_catalog.transaction_timestamp();
    v_window timestamptz;
    v_account_id text;
    v_delivery_email text;
    v_rate_key_hash bytea;
BEGIN
    -- ASVS 2.2.1 and 2.2.2: validate the closed credential shape before a
    -- lookup or rate-limit write. The Rust boundary repeats these limits.
    IF p_normalized_email IS NULL
       OR char_length(p_normalized_email) NOT BETWEEN 3 AND 320
       OR p_normalized_email <> lower(btrim(p_normalized_email))
    THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid email authentication challenge input';
    END IF;
    v_rate_key_hash := sha256(convert_to(p_normalized_email, 'UTF8'));
    v_window := date_trunc('hour', v_now)
        + (floor(extract(minute FROM v_now) / 10) * interval '10 minutes');
    -- ASVS 2.4.1: every address, including an unknown one, gets the same
    -- database-authoritative five-request ten-minute budget.
    INSERT INTO ple_private.authentication_rate_limit (
        scope, key_hash, window_started_at, consumed_attempts
    ) VALUES ('email', v_rate_key_hash, v_window, 1)
    ON CONFLICT (scope, key_hash, window_started_at) DO UPDATE
        SET consumed_attempts = ple_private.authentication_rate_limit.consumed_attempts + 1,
            updated_at = v_now
        WHERE ple_private.authentication_rate_limit.consumed_attempts < 5;
    IF NOT FOUND THEN RETURN QUERY SELECT NULL::text, false; RETURN; END IF;
    SELECT account.account_id, email.delivery_email
      INTO v_account_id, v_delivery_email
      FROM ple_private.account_authentication_email AS email
      JOIN ple_private.account AS account ON account.account_id = email.account_id
      JOIN LATERAL (
          SELECT state.state FROM ple_private.account_state_event AS state
          WHERE state.account_id = account.account_id
          ORDER BY state.occurred_at DESC, state.event_id DESC LIMIT 1
      ) AS current_state ON current_state.state = 'active'
     WHERE email.normalized_email = p_normalized_email
       AND account.user_role IN ('student', 'instructor')
     FOR UPDATE OF account;
    -- ASVS 6.2.1 and 6.3.3: issue a non-persisted cover code through the
    -- same provider path for an unknown or inactive address.  This avoids a
    -- provider-failure status or timing oracle while creating no credential.
    IF NOT FOUND THEN RETURN QUERY SELECT p_normalized_email, false; RETURN; END IF;
    RETURN QUERY SELECT v_delivery_email, true;
END
$$;

-- Commits a provider-accepted code. Older codes remain usable if SMTP fails.
CREATE FUNCTION ple_private.commit_email_authentication_challenge(
    p_challenge_id uuid, p_normalized_email text, p_proof_hash bytea,
    p_browser_binding_hash bytea, p_lifetime_seconds bigint
)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, ple_private, ple_data
AS $$
DECLARE
    v_now timestamptz := pg_catalog.transaction_timestamp();
    v_account_id text;
    v_rate_key_hash bytea;
BEGIN
    IF p_challenge_id IS NULL OR p_normalized_email IS NULL
       OR char_length(p_normalized_email) NOT BETWEEN 3 AND 320
       OR p_normalized_email <> lower(btrim(p_normalized_email))
       OR pg_catalog.octet_length(p_proof_hash) <> 32
       OR pg_catalog.octet_length(p_browser_binding_hash) <> 32
       OR p_lifetime_seconds NOT BETWEEN 1 AND 600 THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid email authentication challenge input';
    END IF;
    SELECT account.account_id INTO v_account_id
      FROM ple_private.account_authentication_email AS email
      JOIN ple_private.account AS account ON account.account_id = email.account_id
      JOIN LATERAL (
          SELECT state.state FROM ple_private.account_state_event AS state
          WHERE state.account_id = account.account_id
          ORDER BY state.occurred_at DESC, state.event_id DESC LIMIT 1
      ) AS current_state ON current_state.state = 'active'
     WHERE email.normalized_email = p_normalized_email
       AND account.user_role IN ('student', 'instructor')
     FOR UPDATE OF account;
    IF NOT FOUND THEN RETURN false; END IF;
    v_rate_key_hash := sha256(convert_to(p_normalized_email, 'UTF8'));
    -- Only the newest provider-accepted normal sign-in code remains usable.
    UPDATE ple_private.email_authentication_challenge
       SET consumed_at = v_now
     WHERE target_account_id = v_account_id
       AND purpose = 'sign_in' AND consumed_at IS NULL;
    INSERT INTO ple_private.email_authentication_challenge (
        challenge_id, token_hash, browser_binding_hash, email_rate_limit_key_hash,
        email, purpose, target_account_id, created_at, expires_at
    ) VALUES (
        p_challenge_id, p_proof_hash, p_browser_binding_hash, v_rate_key_hash,
        p_normalized_email, 'sign_in', v_account_id, v_now,
        v_now + p_lifetime_seconds * interval '1 second'
    );
    RETURN true;
END
$$;

CREATE FUNCTION ple_private.start_passkey_ceremony(
    p_ceremony_id uuid, p_account_id text, p_browser_binding_hash bytea,
    p_state bytea, p_lifetime_seconds bigint
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, ple_private, ple_data
AS $$
DECLARE v_now timestamptz := pg_catalog.transaction_timestamp();
BEGIN
    IF p_ceremony_id IS NULL OR pg_catalog.octet_length(p_browser_binding_hash) <> 32
       OR pg_catalog.octet_length(p_state) NOT BETWEEN 1 AND 16384
       OR p_lifetime_seconds NOT BETWEEN 1 AND 600 THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid passkey ceremony input';
    END IF;
    IF p_account_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM ple_private.account AS account
        JOIN LATERAL (
            SELECT event.state FROM ple_private.account_state_event AS event
            WHERE event.account_id = account.account_id
            ORDER BY event.occurred_at DESC, event.event_id DESC LIMIT 1
        ) AS state ON state.state = 'active'
        WHERE account.account_id = p_account_id
          AND account.user_role IN ('student', 'instructor')
    ) THEN
        RETURN false;
    END IF;
    -- Serialize replacement for this browser binding even when no older row
    -- exists yet; row locking alone cannot cover that empty-set race.
    PERFORM pg_catalog.pg_advisory_xact_lock(
        pg_catalog.hashtextextended(pg_catalog.encode(p_browser_binding_hash, 'hex'), 0)
    );
    -- One active ceremony per browser binding bounds stale ceremony accumulation.
    UPDATE ple_private.passkey_ceremony SET consumed_at = v_now
     WHERE browser_binding_hash = p_browser_binding_hash AND consumed_at IS NULL;
    INSERT INTO ple_private.passkey_ceremony (
        ceremony_id, kind, target_account_id, browser_binding_hash, state, created_at, expires_at
    ) VALUES (
        p_ceremony_id,
        CASE WHEN p_account_id IS NULL THEN 'authentication'::ple_data.passkey_ceremony_kind
             ELSE 'registration'::ple_data.passkey_ceremony_kind END,
        p_account_id, p_browser_binding_hash, p_state, v_now,
        v_now + p_lifetime_seconds * interval '1 second'
    );
    RETURN true;
END
$$;

CREATE FUNCTION ple_private.take_passkey_ceremony(
    p_ceremony_id uuid, p_account_id text, p_browser_binding_hash bytea
) RETURNS TABLE (state bytea)
LANGUAGE sql SECURITY DEFINER
SET search_path = pg_catalog, ple_private
AS $$
    UPDATE ple_private.passkey_ceremony SET consumed_at = pg_catalog.transaction_timestamp()
     WHERE ceremony_id = p_ceremony_id
       AND browser_binding_hash = p_browser_binding_hash
       AND consumed_at IS NULL AND expires_at > pg_catalog.clock_timestamp()
       AND pg_catalog.octet_length(p_browser_binding_hash) = 32
       AND ((p_account_id IS NULL AND kind = 'authentication')
         OR (p_account_id IS NOT NULL AND kind = 'registration' AND target_account_id = p_account_id))
     RETURNING passkey_ceremony.state
$$;

CREATE FUNCTION ple_private.passkey_registration_details(p_account_id text)
RETURNS TABLE (email text, state bytea)
LANGUAGE sql SECURITY DEFINER
SET search_path = pg_catalog, ple_private
AS $$
    SELECT email.normalized_email, passkey.credential_state
    FROM ple_private.account AS account
    JOIN LATERAL (
        SELECT event.state FROM ple_private.account_state_event AS event
        WHERE event.account_id = account.account_id
        ORDER BY event.occurred_at DESC, event.event_id DESC LIMIT 1
    ) AS account_state ON account_state.state = 'active'
    JOIN ple_private.account_authentication_email AS email ON email.account_id = account.account_id
    LEFT JOIN ple_private.passkey AS passkey
      ON passkey.account_id = account.account_id AND passkey.revoked_at IS NULL
    WHERE account.account_id = p_account_id
      AND account.user_role IN ('student', 'instructor')
    ORDER BY passkey.created_at NULLS FIRST
$$;

CREATE FUNCTION ple_private.register_passkey_credential(
    p_account_id text, p_credential_id_hash bytea, p_credential_state bytea
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, ple_private
AS $$
DECLARE v_now timestamptz := pg_catalog.transaction_timestamp();
BEGIN
    IF pg_catalog.octet_length(p_credential_id_hash) <> 32
       OR pg_catalog.octet_length(p_credential_state) NOT BETWEEN 1 AND 16384 THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid passkey credential input';
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM ple_private.account AS account
        JOIN LATERAL (
            SELECT event.state FROM ple_private.account_state_event AS event
            WHERE event.account_id = account.account_id
            ORDER BY event.occurred_at DESC, event.event_id DESC LIMIT 1
        ) AS account_state ON account_state.state = 'active'
        WHERE account.account_id = p_account_id
          AND account.user_role IN ('student', 'instructor')
    ) THEN RETURN false; END IF;
    INSERT INTO ple_private.passkey (
        passkey_id, account_id, credential_id_hash, label, credential_state, created_at
    ) VALUES (gen_random_uuid(), p_account_id, p_credential_id_hash, 'Passkey', p_credential_state, v_now)
    ON CONFLICT (credential_id_hash) DO NOTHING;
    RETURN FOUND;
END
$$;

CREATE FUNCTION ple_private.find_passkey_credential(p_credential_id_hash bytea)
RETURNS TABLE (account_id text, user_role text, state bytea)
LANGUAGE sql SECURITY DEFINER
SET search_path = pg_catalog, ple_private
AS $$
    SELECT account.account_id::text, account.user_role::text, passkey.credential_state
    FROM ple_private.passkey AS passkey
    JOIN ple_private.account AS account ON account.account_id = passkey.account_id
    JOIN LATERAL (
        SELECT event.state FROM ple_private.account_state_event AS event
        WHERE event.account_id = account.account_id
        ORDER BY event.occurred_at DESC, event.event_id DESC LIMIT 1
    ) AS account_state ON account_state.state = 'active'
    WHERE passkey.credential_id_hash = p_credential_id_hash
      AND pg_catalog.octet_length(p_credential_id_hash) = 32
      AND passkey.revoked_at IS NULL
      AND account.user_role IN ('student', 'instructor')
$$;

CREATE FUNCTION ple_private.update_passkey_credential(
    p_account_id text, p_credential_id_hash bytea, p_previous_state bytea, p_new_state bytea
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, ple_private
AS $$
BEGIN
    IF pg_catalog.octet_length(p_credential_id_hash) <> 32
       OR pg_catalog.octet_length(p_previous_state) NOT BETWEEN 1 AND 16384
       OR pg_catalog.octet_length(p_new_state) NOT BETWEEN 1 AND 16384 THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid passkey credential update';
    END IF;
    UPDATE ple_private.passkey SET credential_state = p_new_state,
        last_used_at = pg_catalog.transaction_timestamp(), updated_at = pg_catalog.transaction_timestamp()
    WHERE account_id = p_account_id AND credential_id_hash = p_credential_id_hash
      AND credential_state = p_previous_state AND revoked_at IS NULL
      AND EXISTS (
          SELECT 1 FROM ple_private.account AS account
          JOIN LATERAL (
              SELECT event.state FROM ple_private.account_state_event AS event
              WHERE event.account_id = account.account_id
              ORDER BY event.occurred_at DESC, event.event_id DESC LIMIT 1
          ) AS account_state ON account_state.state = 'active'
          WHERE account.account_id = p_account_id
            AND account.user_role IN ('student', 'instructor')
      );
    RETURN FOUND;
END
$$;

CREATE FUNCTION ple_private.provision_sysadmin_totp_credential(
    p_account_id text, p_encryption_key_id text, p_seed_nonce bytea, p_encrypted_seed bytea
)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, ple_private
AS $$
DECLARE v_now timestamptz := pg_catalog.transaction_timestamp();
BEGIN
    -- ASVS 2.2.1: reject malformed cipher parts before any security decision.
    IF p_account_id IS NULL OR char_length(p_encryption_key_id) NOT BETWEEN 1 AND 128
       OR pg_catalog.octet_length(p_seed_nonce) <> 24
       OR pg_catalog.octet_length(p_encrypted_seed) NOT BETWEEN 36 AND 80 THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid Sysadmin TOTP credential input';
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM ple_private.account AS account
        JOIN LATERAL (
            SELECT event.state FROM ple_private.account_state_event AS event
            WHERE event.account_id = account.account_id
            ORDER BY event.occurred_at DESC, event.event_id DESC LIMIT 1
        ) AS state ON state.state = 'active'
        WHERE account.account_id = p_account_id AND account.user_role = 'sysadmin'
    ) THEN
        RAISE EXCEPTION USING ERRCODE = '23503', MESSAGE = 'Active Sysadmin Account required';
    END IF;
    INSERT INTO ple_private.sysadmin_totp_credential (
        account_id, encryption_key_id, seed_nonce, encrypted_seed, provisioned_at
    ) VALUES (p_account_id, p_encryption_key_id, p_seed_nonce, p_encrypted_seed, v_now)
    ON CONFLICT (account_id) DO UPDATE SET
        encryption_key_id = EXCLUDED.encryption_key_id,
        seed_nonce = EXCLUDED.seed_nonce,
        encrypted_seed = EXCLUDED.encrypted_seed,
        provisioned_at = EXCLUDED.provisioned_at;
END
$$;

CREATE FUNCTION ple_private.create_pending_sysadmin_totp_attestation(
    p_attestation_id uuid, p_account_id text, p_browser_binding_hash bytea,
    p_lifetime_seconds bigint
)
RETURNS TABLE (sysadmin_totp_attestation_id uuid)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, ple_private
AS $$
DECLARE v_now timestamptz := pg_catalog.transaction_timestamp();
BEGIN
    IF p_attestation_id IS NULL OR p_account_id IS NULL
       OR pg_catalog.octet_length(p_browser_binding_hash) <> 32
       OR p_lifetime_seconds NOT BETWEEN 1 AND 600 THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid Sysadmin TOTP attestation input';
    END IF;
    -- ASVS 2.3.1: role and active state come only from the database.  A
    -- non-Sysadmin receives the same empty result as an unknown Account.
    RETURN QUERY
    INSERT INTO ple_private.sysadmin_totp_attestation (
        sysadmin_totp_attestation_id, account_id, browser_binding_hash, created_at, expires_at
    ) SELECT p_attestation_id, account.account_id, p_browser_binding_hash, v_now,
             v_now + p_lifetime_seconds * interval '1 second'
      FROM ple_private.account AS account
      JOIN ple_private.sysadmin_totp_credential AS credential
        ON credential.account_id = account.account_id
      JOIN LATERAL (
          SELECT event.state FROM ple_private.account_state_event AS event
          WHERE event.account_id = account.account_id
          ORDER BY event.occurred_at DESC, event.event_id DESC LIMIT 1
      ) AS state ON state.state = 'active'
     WHERE account.account_id = p_account_id AND account.user_role = 'sysadmin'
    RETURNING sysadmin_totp_attestation.sysadmin_totp_attestation_id;
END
$$;

CREATE FUNCTION ple_private.load_pending_sysadmin_totp_attestation(
    p_attestation_id uuid, p_browser_binding_hash bytea
)
RETURNS TABLE (
    account_id text, encryption_key_id text, seed_nonce bytea, encrypted_seed bytea
)
LANGUAGE sql SECURITY DEFINER
SET search_path = pg_catalog, ple_private
AS $$
    SELECT attestation.account_id, credential.encryption_key_id, credential.seed_nonce,
           credential.encrypted_seed
      FROM ple_private.sysadmin_totp_attestation AS attestation
      JOIN ple_private.sysadmin_totp_credential AS credential
        ON credential.account_id = attestation.account_id
      JOIN ple_private.account AS account ON account.account_id = attestation.account_id
      JOIN LATERAL (
          SELECT event.state FROM ple_private.account_state_event AS event
          WHERE event.account_id = account.account_id
          ORDER BY event.occurred_at DESC, event.event_id DESC LIMIT 1
      ) AS state ON state.state = 'active'
     WHERE attestation.sysadmin_totp_attestation_id = p_attestation_id
       AND attestation.browser_binding_hash = p_browser_binding_hash
       AND attestation.consumed_at IS NULL
       AND attestation.expires_at > pg_catalog.clock_timestamp()
       AND account.user_role = 'sysadmin'
       AND pg_catalog.octet_length(p_browser_binding_hash) = 32
$$;

CREATE FUNCTION ple_private.reserve_sysadmin_totp_verification_attempt(
    p_attestation_id uuid, p_browser_binding_hash bytea
)
RETURNS TABLE (account_id text)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, ple_private
AS $$
DECLARE
    v_now timestamptz := pg_catalog.transaction_timestamp();
    v_candidate record;
    v_attempt record;
    v_next_count integer;
BEGIN
    IF p_attestation_id IS NULL OR pg_catalog.octet_length(p_browser_binding_hash) <> 32 THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid Sysadmin TOTP verification attempt input';
    END IF;
    -- ASVS 2.3.1 and 2.3.3: lock the single server-resolved pending
    -- attestation first. Unknown, expired, consumed, inactive, wrong-browser,
    -- and non-Sysadmin requests allocate no mutable attempt state.
    SELECT attestation.account_id, attestation.expires_at
      INTO v_candidate
      FROM ple_private.sysadmin_totp_attestation AS attestation
      JOIN ple_private.account AS account ON account.account_id = attestation.account_id
      JOIN LATERAL (
          SELECT event.state FROM ple_private.account_state_event AS event
          WHERE event.account_id = account.account_id
          ORDER BY event.occurred_at DESC, event.event_id DESC LIMIT 1
      ) AS state ON state.state = 'active'
     WHERE attestation.sysadmin_totp_attestation_id = p_attestation_id
       AND attestation.browser_binding_hash = p_browser_binding_hash
       AND attestation.consumed_at IS NULL
       AND attestation.expires_at > pg_catalog.clock_timestamp()
       AND account.user_role = 'sysadmin'
     FOR UPDATE OF attestation;
    IF NOT FOUND THEN RETURN; END IF;

    SELECT attempt.account_id, attempt.browser_binding_hash, attempt.window_started_at,
           attempt.charged_attempt_count, attempt.locked_until
      INTO v_attempt
      FROM ple_private.sysadmin_totp_verification_attempt AS attempt
     WHERE attempt.sysadmin_totp_attestation_id = p_attestation_id
     FOR UPDATE;
    IF FOUND AND (v_attempt.account_id IS DISTINCT FROM v_candidate.account_id
                  OR v_attempt.browser_binding_hash IS DISTINCT FROM p_browser_binding_hash) THEN
        RAISE EXCEPTION USING ERRCODE = '55000', MESSAGE = 'Sysadmin TOTP attempt binding is invalid';
    END IF;
    IF FOUND AND v_attempt.locked_until IS NOT NULL AND v_attempt.locked_until > v_now THEN
        RETURN;
    END IF;
    IF NOT FOUND OR v_attempt.window_started_at + interval '10 minutes' <= v_now THEN
        INSERT INTO ple_private.sysadmin_totp_verification_attempt (
            sysadmin_totp_attestation_id, account_id, browser_binding_hash, window_started_at,
            charged_attempt_count, locked_until
        ) VALUES (
            p_attestation_id, v_candidate.account_id, p_browser_binding_hash, v_now, 1, NULL
        ) ON CONFLICT (sysadmin_totp_attestation_id) DO UPDATE SET
            account_id = EXCLUDED.account_id,
            browser_binding_hash = EXCLUDED.browser_binding_hash,
            window_started_at = EXCLUDED.window_started_at,
            charged_attempt_count = EXCLUDED.charged_attempt_count,
            locked_until = EXCLUDED.locked_until;
    ELSE
        v_next_count := v_attempt.charged_attempt_count + 1;
        IF v_next_count > 5 THEN RETURN; END IF;
        UPDATE ple_private.sysadmin_totp_verification_attempt AS attempt
           SET charged_attempt_count = v_next_count,
               locked_until = CASE WHEN v_next_count = 5 THEN v_candidate.expires_at ELSE NULL END
         WHERE attempt.sysadmin_totp_attestation_id = p_attestation_id;
    END IF;
    RETURN QUERY SELECT v_candidate.account_id::text;
END
$$;

CREATE FUNCTION ple_private.consume_sysadmin_totp_attestation_into_session(
    p_attestation_id uuid, p_browser_binding_hash bytea, p_totp_counter bigint,
    p_session_id uuid, p_token_hash bytea, p_lifetime_seconds bigint
)
RETURNS TABLE (session_id uuid, token_hash bytea, account_id text, user_role text,
               created_at timestamp with time zone, expires_at timestamp with time zone)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, ple_private
AS $$
DECLARE v_now timestamptz := pg_catalog.transaction_timestamp();
BEGIN
    IF p_attestation_id IS NULL OR p_session_id IS NULL
       OR pg_catalog.octet_length(p_browser_binding_hash) <> 32
       OR p_totp_counter < 0 OR pg_catalog.octet_length(p_token_hash) <> 32
       OR p_lifetime_seconds NOT BETWEEN 1 AND 31536000 THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid Sysadmin TOTP completion input';
    END IF;
    -- ASVS 2.3.1, 2.3.3, and 6.5.1: lock the pending browser-bound ceremony,
    -- reserve the Account/counter once, create the session, then mark the
    -- ceremony consumed.  Any failed later step rolls the transaction back.
    RETURN QUERY
    WITH candidate AS MATERIALIZED (
        SELECT attestation.sysadmin_totp_attestation_id, attestation.account_id
          FROM ple_private.sysadmin_totp_attestation AS attestation
          JOIN ple_private.account AS account ON account.account_id = attestation.account_id
          JOIN LATERAL (
              SELECT event.state FROM ple_private.account_state_event AS event
              WHERE event.account_id = account.account_id
              ORDER BY event.occurred_at DESC, event.event_id DESC LIMIT 1
          ) AS state ON state.state = 'active'
         WHERE attestation.sysadmin_totp_attestation_id = p_attestation_id
           AND attestation.browser_binding_hash = p_browser_binding_hash
           AND attestation.consumed_at IS NULL
           AND attestation.expires_at > pg_catalog.clock_timestamp()
           AND account.user_role = 'sysadmin'
         FOR UPDATE OF attestation
    ), counter_once AS (
        INSERT INTO ple_private.sysadmin_totp_used_counter (account_id, totp_counter, used_at)
        SELECT candidate.account_id, p_totp_counter, v_now FROM candidate
        ON CONFLICT ON CONSTRAINT sysadmin_totp_used_counter_pkey DO NOTHING
        RETURNING sysadmin_totp_used_counter.account_id
    ), created AS (
        INSERT INTO ple_private.authenticated_session (
            session_id, account_id, user_role, token_hash, created_at, expires_at
        ) SELECT p_session_id, candidate.account_id, account.user_role, p_token_hash, v_now,
                 v_now + p_lifetime_seconds * interval '1 second'
            FROM candidate
            JOIN counter_once ON counter_once.account_id = candidate.account_id
            JOIN ple_private.account AS account ON account.account_id = candidate.account_id
        RETURNING authenticated_session.session_id, authenticated_session.token_hash,
                  authenticated_session.account_id, authenticated_session.user_role,
                  authenticated_session.created_at, authenticated_session.expires_at
    ), consumed AS (
        UPDATE ple_private.sysadmin_totp_attestation AS attestation SET consumed_at = v_now
          FROM created
         WHERE attestation.sysadmin_totp_attestation_id = p_attestation_id
           AND attestation.account_id = created.account_id
        RETURNING attestation.sysadmin_totp_attestation_id
    ) SELECT created.session_id, created.token_hash, created.account_id::text, created.user_role::text,
             created.created_at, created.expires_at
        FROM created CROSS JOIN consumed;
END
$$;

SET LOCAL ROLE ple_api_owner;

CREATE FUNCTION ple_api.resolve_and_install_session(p_token_hash bytea)
RETURNS TABLE (account_id text, session_id uuid, user_role text, token_hash bytea,
               created_at timestamp with time zone, expires_at timestamp with time zone)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, ple_api, ple_private
AS $$
DECLARE resolved record;
BEGIN
    SELECT * INTO resolved FROM ple_private.resolve_active_authenticated_session(p_token_hash);
    -- An expired, revoked, deactivated, or unknown session is an ordinary
    -- unauthenticated outcome, not database infrastructure failure. Returning
    -- no row lets the HTTP boundary apply its nonenumerating route policy.
    IF NOT FOUND THEN RETURN; END IF;
    PERFORM pg_catalog.set_config('ple.session_account_id', resolved.account_id::text, true);
    PERFORM pg_catalog.set_config('ple.session_id', resolved.session_id::text, true);
    RETURN QUERY SELECT resolved.account_id, resolved.session_id, resolved.user_role,
        resolved.token_hash, resolved.created_at, resolved.expires_at;
END
$$;

CREATE FUNCTION ple_api.create_authenticated_session(
    p_session_id uuid, p_account_id text, p_token_hash bytea, p_lifetime_seconds bigint
)
RETURNS TABLE (session_id uuid, token_hash bytea, account_id text, user_role text,
               created_at timestamp with time zone, expires_at timestamp with time zone)
LANGUAGE sql SECURITY DEFINER
SET search_path = pg_catalog, ple_api, ple_private
AS $$ SELECT * FROM ple_private.create_authenticated_session(
    p_session_id, p_account_id, p_token_hash, p_lifetime_seconds
) $$;

CREATE FUNCTION ple_api.revoke_authenticated_session(p_token_hash bytea)
RETURNS void LANGUAGE sql SECURITY DEFINER
SET search_path = pg_catalog, ple_api, ple_private
AS $$ SELECT ple_private.revoke_authenticated_session(p_token_hash) $$;

CREATE FUNCTION ple_api.consume_email_authentication_challenge(
    p_challenge_id uuid, p_proof_hash bytea, p_browser_binding_hash bytea
)
RETURNS TABLE (account_id text, user_role text)
LANGUAGE sql SECURITY DEFINER
SET search_path = pg_catalog, ple_api, ple_private
AS $$ SELECT * FROM ple_private.consume_email_authentication_challenge(
    p_challenge_id, p_proof_hash, p_browser_binding_hash
) $$;

CREATE FUNCTION ple_api.prepare_email_authentication_challenge(
    p_normalized_email text
)
RETURNS TABLE (delivery_email text, eligible boolean) LANGUAGE sql SECURITY DEFINER
SET search_path = pg_catalog, ple_api, ple_private
AS $$ SELECT * FROM ple_private.prepare_email_authentication_challenge(p_normalized_email) $$;

CREATE FUNCTION ple_api.commit_email_authentication_challenge(
    p_challenge_id uuid, p_normalized_email text, p_proof_hash bytea,
    p_browser_binding_hash bytea, p_lifetime_seconds bigint
)
RETURNS boolean LANGUAGE sql SECURITY DEFINER
SET search_path = pg_catalog, ple_api, ple_private
AS $$ SELECT ple_private.commit_email_authentication_challenge(
    p_challenge_id, p_normalized_email, p_proof_hash,
    p_browser_binding_hash, p_lifetime_seconds
) $$;

CREATE FUNCTION ple_api.start_passkey_ceremony(
    p_ceremony_id uuid, p_account_id text, p_browser_binding_hash bytea,
    p_state bytea, p_lifetime_seconds bigint
) RETURNS boolean LANGUAGE sql SECURITY DEFINER
SET search_path = pg_catalog, ple_api, ple_private
AS $$ SELECT ple_private.start_passkey_ceremony(
    p_ceremony_id, p_account_id, p_browser_binding_hash, p_state, p_lifetime_seconds
) $$;

CREATE FUNCTION ple_api.take_passkey_ceremony(
    p_ceremony_id uuid, p_account_id text, p_browser_binding_hash bytea
) RETURNS TABLE (state bytea) LANGUAGE sql SECURITY DEFINER
SET search_path = pg_catalog, ple_api, ple_private
AS $$ SELECT * FROM ple_private.take_passkey_ceremony(
    p_ceremony_id, p_account_id, p_browser_binding_hash
) $$;

CREATE FUNCTION ple_api.passkey_registration_details(p_account_id text)
RETURNS TABLE (email text, state bytea) LANGUAGE sql SECURITY DEFINER
SET search_path = pg_catalog, ple_api, ple_private
AS $$ SELECT * FROM ple_private.passkey_registration_details(p_account_id) $$;

CREATE FUNCTION ple_api.register_passkey_credential(
    p_account_id text, p_credential_id_hash bytea, p_credential_state bytea
) RETURNS boolean LANGUAGE sql SECURITY DEFINER
SET search_path = pg_catalog, ple_api, ple_private
AS $$ SELECT ple_private.register_passkey_credential(
    p_account_id, p_credential_id_hash, p_credential_state
) $$;

CREATE FUNCTION ple_api.find_passkey_credential(p_credential_id_hash bytea)
RETURNS TABLE (account_id text, user_role text, state bytea) LANGUAGE sql SECURITY DEFINER
SET search_path = pg_catalog, ple_api, ple_private
AS $$ SELECT * FROM ple_private.find_passkey_credential(p_credential_id_hash) $$;

CREATE FUNCTION ple_api.update_passkey_credential(
    p_account_id text, p_credential_id_hash bytea, p_previous_state bytea, p_new_state bytea
) RETURNS boolean LANGUAGE sql SECURITY DEFINER
SET search_path = pg_catalog, ple_api, ple_private
AS $$ SELECT ple_private.update_passkey_credential(
    p_account_id, p_credential_id_hash, p_previous_state, p_new_state
) $$;

CREATE FUNCTION ple_api.provision_sysadmin_totp_credential(
    p_account_id text, p_encryption_key_id text, p_seed_nonce bytea, p_encrypted_seed bytea
)
RETURNS void LANGUAGE sql SECURITY DEFINER
SET search_path = pg_catalog, ple_api, ple_private
AS $$ SELECT ple_private.provision_sysadmin_totp_credential(
    p_account_id, p_encryption_key_id, p_seed_nonce, p_encrypted_seed
) $$;

CREATE FUNCTION ple_api.create_pending_sysadmin_totp_attestation(
    p_attestation_id uuid, p_account_id text, p_browser_binding_hash bytea,
    p_lifetime_seconds bigint
)
RETURNS TABLE (sysadmin_totp_attestation_id uuid)
LANGUAGE sql SECURITY DEFINER
SET search_path = pg_catalog, ple_api, ple_private
AS $$ SELECT * FROM ple_private.create_pending_sysadmin_totp_attestation(
    p_attestation_id, p_account_id, p_browser_binding_hash, p_lifetime_seconds
) $$;

CREATE FUNCTION ple_api.load_pending_sysadmin_totp_attestation(
    p_attestation_id uuid, p_browser_binding_hash bytea
)
RETURNS TABLE (
    account_id text, encryption_key_id text, seed_nonce bytea, encrypted_seed bytea
)
LANGUAGE sql SECURITY DEFINER
SET search_path = pg_catalog, ple_api, ple_private
AS $$ SELECT * FROM ple_private.load_pending_sysadmin_totp_attestation(
    p_attestation_id, p_browser_binding_hash
) $$;

CREATE FUNCTION ple_api.reserve_sysadmin_totp_verification_attempt(
    p_attestation_id uuid, p_browser_binding_hash bytea
)
RETURNS TABLE (account_id text)
LANGUAGE sql SECURITY DEFINER
SET search_path = pg_catalog, ple_api, ple_private
AS $$ SELECT * FROM ple_private.reserve_sysadmin_totp_verification_attempt(
    p_attestation_id, p_browser_binding_hash
) $$;

CREATE FUNCTION ple_api.consume_sysadmin_totp_attestation_into_session(
    p_attestation_id uuid, p_browser_binding_hash bytea, p_totp_counter bigint,
    p_session_id uuid, p_token_hash bytea, p_lifetime_seconds bigint
)
RETURNS TABLE (session_id uuid, token_hash bytea, account_id text, user_role text,
               created_at timestamp with time zone, expires_at timestamp with time zone)
LANGUAGE sql SECURITY DEFINER
SET search_path = pg_catalog, ple_api, ple_private
AS $$ SELECT * FROM ple_private.consume_sysadmin_totp_attestation_into_session(
    p_attestation_id, p_browser_binding_hash, p_totp_counter, p_session_id,
    p_token_hash, p_lifetime_seconds
) $$;

SET LOCAL ROLE ple_private_owner;

-- Hardcoded 7-day grace. Expired and revoked sessions, expired or consumed
-- challenges and ceremonies, and old rate-limit windows are non-FERPA growth.
CREATE FUNCTION ple_private.sweep_expired_authentication_growth(
    p_evaluated_at timestamptz
) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, ple_private
AS $$
DECLARE
    grace interval := INTERVAL '7 days';
    cutoff timestamptz;
    deleted integer := 0;
    batch integer;
BEGIN
    IF p_evaluated_at IS NULL THEN
        RAISE EXCEPTION USING ERRCODE = '22023',
            MESSAGE = 'Authentication growth sweep requires an evaluation instant';
    END IF;
    cutoff := p_evaluated_at - grace;
    DELETE FROM ple_private.authenticated_session
     WHERE (revoked_at IS NOT NULL AND revoked_at <= cutoff)
        OR expires_at <= cutoff;
    GET DIAGNOSTICS batch = ROW_COUNT;
    deleted := deleted + batch;
    DELETE FROM ple_private.email_authentication_challenge
     WHERE (consumed_at IS NOT NULL AND consumed_at <= cutoff)
        OR expires_at <= cutoff;
    GET DIAGNOSTICS batch = ROW_COUNT;
    deleted := deleted + batch;
    DELETE FROM ple_private.passkey_ceremony
     WHERE (consumed_at IS NOT NULL AND consumed_at <= cutoff)
        OR expires_at <= cutoff;
    GET DIAGNOSTICS batch = ROW_COUNT;
    deleted := deleted + batch;
    DELETE FROM ple_private.authentication_rate_limit
     WHERE window_started_at <= cutoff;
    GET DIAGNOSTICS batch = ROW_COUNT;
    deleted := deleted + batch;
    RETURN deleted;
END
$$;

SET LOCAL ROLE ple_api_owner;

CREATE FUNCTION ple_api.sweep_expired_authentication_growth(
    p_evaluated_at timestamptz
) RETURNS integer
LANGUAGE sql SECURITY DEFINER
SET search_path = pg_catalog, ple_api, ple_private
AS $$ SELECT ple_private.sweep_expired_authentication_growth(p_evaluated_at) $$;
