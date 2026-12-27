-- Relative Strength tab: date-matched stock and VN-Index closes from the 2021 programme.
-- Reads the canonical stored rows only, like stock_analysis_data for the price
-- and the EOD benchmark loader for the index. Nothing is written.
create or replace function public.relative_strength_series(p_symbol text, p_to date default null)
returns jsonb language sql stable security invoker set search_path = '' as $$
with bounds as (
  select coalesce(p_to, current_date) as last_day
), stock as (
  select s.id, s.symbol, s.company_name, s.sector, s.exchange
  from public.symbols s
  where s.symbol = upper(p_symbol) and s.active
), revision as (
  select d.data_revision
  from public.daily_prices d
  cross join stock
  where d.symbol_id = stock.id and d.data_revision is not null
    and (d.quality_status = 'VALID'
      or (d.quality_status = 'WARNING' and d.price_basis = 'VENDOR_CORPORATE_ACTION_ADJUSTED'))
    and d.trading_date <= (select last_day from bounds)
  order by d.trading_date desc
  limit 1
), index_sessions as (
  select ip.trading_date, ip.close, ip.source
  from public.market_index_prices ip
  join public.market_indices i on i.id = ip.index_id and i.code = 'VNINDEX'
  where ip.trading_date >= date '2021-01-01' and ip.trading_date <= (select last_day from bounds)
    and ip.close > 0
), index_family as (
  select source from index_sessions order by trading_date desc limit 1
), index_rows as (
  -- One index vendor for the whole window, as the EOD benchmark loader does.
  select s.trading_date, s.close
  from index_sessions s
  cross join index_family f
  where case
    when f.source = 'VCI_DIRECT' then s.source = 'VCI_DIRECT'
    when left(f.source, 4) = 'VCI_' then left(s.source, 4) = 'VCI_'
    when left(f.source, 3) = 'KBS' then left(s.source, 3) = 'KBS'
    else s.source = f.source end
), price_rows as (
  select d.trading_date, d.close, d.source
  from public.daily_prices d
  cross join stock
  cross join revision
  where d.symbol_id = stock.id and d.data_revision = revision.data_revision
    and (d.quality_status = 'VALID'
      or (d.quality_status = 'WARNING' and d.price_basis = 'VENDOR_CORPORATE_ACTION_ADJUSTED'))
    and d.trading_date >= date '2021-01-01' and d.trading_date <= (select last_day from bounds)
    and d.close > 0
), aligned as (
  select i.trading_date, p.close as price, i.close as index_close
  from index_rows i
  join price_rows p on p.trading_date = i.trading_date
)
select jsonb_build_object(
  'symbol', stock.symbol,
  'company_name', stock.company_name,
  'sector', stock.sector,
  'exchange', stock.exchange,
  'first', (select min(trading_date) from aligned),
  'last', (select max(trading_date) from aligned),
  'stock_first', (select min(trading_date) from price_rows),
  'revision', (select data_revision from revision),
  'price_source', (select string_agg(distinct source, ', ') from price_rows),
  'index_source', (select source from index_family),
  'd', coalesce((select jsonb_agg(trading_date order by trading_date) from aligned), '[]'::jsonb),
  'p', coalesce((select jsonb_agg(price order by trading_date) from aligned), '[]'::jsonb),
  'i', coalesce((select jsonb_agg(index_close order by trading_date) from aligned), '[]'::jsonb),
  -- Index sessions after the symbol's first usable bar that have no stock price.
  'missing', coalesce((
    select jsonb_agg(i.trading_date order by i.trading_date)
    from index_rows i
    cross join (select min(trading_date) as first_day from price_rows) f
    where i.trading_date > f.first_day
      and not exists (select 1 from price_rows p where p.trading_date = i.trading_date)
  ), '[]'::jsonb)
)
-- An unknown or inactive symbol still returns one object with empty arrays.
from (select 1 as one) origin
left join stock on true
$$;

revoke all on function public.relative_strength_series(text, date) from public, anon;
grant execute on function public.relative_strength_series(text, date) to authenticated;
