create table public.hdc_v2_fft_sessions (
 id text primary key,
 title text not null,
 notes text[] not null,
 assets jsonb not null check(jsonb_typeof(assets)='array')
);
alter table public.hdc_v2_fft_sessions enable row level security;
revoke all on public.hdc_v2_fft_sessions from anon,authenticated;
grant select on public.hdc_v2_fft_sessions to authenticated;
create policy fft_session_read on public.hdc_v2_fft_sessions for select to authenticated using ((select hdc_v2_private.is_approved()));
