-- The CRM Notification templates page needs these rows. They were only created by the dev seed, so production had none and the page never finished loading.
-- Idempotent: existing (possibly edited) rows are left alone.
insert into notification_templates (id,event,audience,channel,variables,title_en,body_en,title_hi,body_hi,active,updated_by) values
('order-searching','Pickup requested','Customer','Push','{order_id}','Finding a vendor','We are finding a vendor near you for order {order_id}.','वेंडर ढूँढ रहे हैं','ऑर्डर {order_id} के लिए आपके पास वेंडर ढूँढ रहे हैं।',true,'seed'),
('order-assigned','Vendor accepted','Customer','Push','{order_id,vendor_shop}','Vendor is on the way','{vendor_shop} accepted order {order_id}.','वेंडर मिल गया','{vendor_shop} ने ऑर्डर {order_id} स्वीकार कर लिया है।',true,'seed'),
('order-arrived','Vendor arrived','Customer','Push','{vendor_shop}','Vendor has arrived','{vendor_shop} is at your door.','वेंडर पहुँच गया','{vendor_shop} आपके दरवाज़े पर है।',true,'seed'),
('order-completed','Pickup completed','Customer','Push','{order_id,total}','Pickup done','Order {order_id} is complete. The vendor pays you {total}.','पिकअप पूरा','ऑर्डर {order_id} पूरा हुआ। वेंडर आपको {total} देगा।',true,'seed'),
('order-no-vendor','No vendor found','Customer','Push','{order_id}','No vendor yet','We could not find a vendor for order {order_id}. Please try again.','अभी वेंडर नहीं मिला','ऑर्डर {order_id} के लिए वेंडर नहीं मिला। कृपया फिर कोशिश करें।',true,'seed'),
('offer-new','New pickup offer','Vendor','Push','{area,distance_km,est_total}','{est_total} pickup, {distance_km} km','New pickup in {area}. Accept within 45 seconds.','नया पिकअप','{area} में नया पिकअप। 45 सेकंड में स्वीकार करें।',true,'seed'),
('kyc-approved','KYC approved','Vendor','Push','{shop}','You are approved','{shop} is approved. Go online to get orders.','आप स्वीकृत हैं','{shop} स्वीकृत हो गया है। ऑर्डर पाने के लिए ऑनलाइन जाएँ।',true,'seed'),
('kyc-rejected','KYC rejected','Vendor','Push','{reason}','Please fix your details','Your KYC needs a change: {reason}','जानकारी सुधारें','आपके KYC में बदलाव चाहिए: {reason}',true,'seed'),
('plan-reminder','Fee plan reminder','Vendor','WhatsApp','{days_left,plan,amount}','Plan ends soon','Your {plan} plan ends in {days_left} days. Renew for {amount} to keep getting orders.','प्लान जल्द खत्म होगा','आपका {plan} प्लान {days_left} दिन में खत्म होगा। ऑर्डर पाते रहने के लिए {amount} में रिन्यू करें।',true,'seed'),
('plan-expired','Fee plan expired','Vendor','WhatsApp','{plan}','Plan has ended','Your {plan} plan has ended. You are offline until you renew.','प्लान खत्म हो गया','आपका {plan} प्लान खत्म हो गया है। रिन्यू करने तक आप ऑफलाइन रहेंगे।',true,'seed'),
('otp-login','Login code','Customer','WhatsApp','{code}','Your Scrapwale code','{code} is your Scrapwale code. Do not share it.','आपका Scrapwale कोड','{code} आपका Scrapwale कोड है। इसे किसी को न बताएँ।',true,'seed'),
('delete-done','Account deleted','Customer','SMS','{}','Account deleted','Your Scrapwale account and personal details have been removed.','अकाउंट हटाया गया','आपका Scrapwale अकाउंट और निजी जानकारी हटा दी गई है।',false,'seed')
on conflict (id) do nothing;
