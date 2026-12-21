-- Grandeza Cards · count clicks on a card's promotion button (feature #18)
alter table public.analytics_events
  drop constraint analytics_events_kind_check,
  add constraint analytics_events_kind_check check (kind in (
    'view', 'save_contact', 'call', 'text', 'email', 'website', 'book', 'social', 'copy_link', 'lead', 'promo'));
