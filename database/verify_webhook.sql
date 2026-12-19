-- Optional read-only diagnostic. Run AFTER a new sandbox trial.
-- Shows the most recent 20 orders even if no webhook was received.
select p.title, o.amount, o.state as local_order_status,
  o.created at time zone 'Asia/Kolkata' as created_ist,
  count(n.payment_id) as distinct_notifications,
  count(n.payment_id) filter(where n.outcome='SUCCESS') as success_notifications,
  max(n.received) at time zone 'Asia/Kolkata' as last_notification_ist,
  case when o.grant_id is not null then 'Granted' else 'No grant' end as access_record
from exam_private.cf_test_orders o join exam_private.plans p on p.id=o.plan
left join exam_private.cf_test_notifications n on n.order_key=o.id
group by o.id,p.title order by o.created desc limit 20;
