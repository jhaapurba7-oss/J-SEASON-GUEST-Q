-- The approved The Han menu prices already include 13% VAT.
-- Prevent checkout from adding VAT or service charge on top of those printed prices.
begin;
update public.settings
set vat_percent=13,
    prices_include_tax=true
where id=1;
commit;
