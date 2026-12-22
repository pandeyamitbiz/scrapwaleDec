# WhatsApp templates to create in Meta

Create these in [WhatsApp Manager](https://business.facebook.com/wa/manage/message-templates/) > Create template. Copy each body exactly.

- Category for all of them: **Utility**, type Default (custom).
- Languages: **English (US)** and **Hindi**, both under the same template name. `admin_order_assigned` is English only. If a Hindi one is not approved, the English one is sent instead.
- Variables are numbers: `{{1}}`, `{{2}}` and so on. No footer and no buttons.
- Header: none, except `customer_order_completed`, which needs **Media > Document** (upload any sample PDF, for example the sample invoice).
- Meta may move the two welcome templates to Marketing on review. They still send, at the marketing rate.
- Also still needed from before: `admin_order_needs_vendor` ({{1}} order id, {{2}} area and pincode).

The text lives in `backend/src/notifications/waTemplates.ts`; this page was generated from it.

## 1. `customer_welcome`

Customer, once, when they first create their profile in the app.

Category: Utility. Header: none.

English (US)

```text
Hello {{1}}, your Scrapwale account is ready. You can book a scrap pickup in the app, and updates about your pickups will come to this WhatsApp number.
```

Hindi

```text
नमस्ते {{1}}, आपका Scrapwale अकाउंट तैयार है। आप ऐप में कबाड़ पिकअप बुक कर सकते हैं, और आपके पिकअप की जानकारी इसी WhatsApp नंबर पर आएगी।
```

Sample values: `{{1}}` Asha

## 2. `customer_order_placed`

Customer, when they place a pickup.

Category: Utility. Header: none.

English (US)

```text
Hello {{1}}, we have received your pickup request.

Order: {{2}}
Items: {{3}}
Pickup time: {{4}}
Address: {{5}}
Estimated value: {{6}}

The final amount depends on the weight measured at your door. The vendor pays you directly.
```

Hindi

```text
नमस्ते {{1}}, हमें आपका पिकअप अनुरोध मिल गया है।

ऑर्डर: {{2}}
सामान: {{3}}
पिकअप का समय: {{4}}
पता: {{5}}
अनुमानित कीमत: {{6}}

अंतिम रकम आपके दरवाज़े पर हुई तौल पर निर्भर करेगी। वेंडर आपको सीधे भुगतान करता है।
```

Sample values: `{{1}}` Asha · `{{2}}` SW-24200 · `{{3}}` Newspaper 10 kg, Iron 5 kg · `{{4}}` As soon as possible · `{{5}}` B-12, Sector 8, Rohini 110085 · `{{6}}` ₹250

## 3. `customer_order_completed`

Customer, when the vendor has paid and the order completes. Sent again with corrected figures if an admin settles a dispute.

Category: Utility. Header: Document (PDF invoice).

English (US)

```text
Hello {{1}}, your pickup is complete.

Order: {{2}}
Collected by: {{3}}
Items: {{4}}
Total paid to you: {{5}}

Your invoice is attached.
```

Hindi

```text
नमस्ते {{1}}, आपका पिकअप पूरा हो गया है।

ऑर्डर: {{2}}
वेंडर: {{3}}
सामान: {{4}}
आपको मिली कुल रकम: {{5}}

आपका इनवॉइस साथ में है।
```

Sample values: `{{1}}` Asha · `{{2}}` SW-24200 · `{{3}}` Sharma Scrap Shop · `{{4}}` Newspaper 11 kg, Iron 5.5 kg · `{{5}}` ₹275

## 4. `vendor_welcome`

Vendor, once, when they register their shop.

Category: Utility. Header: none.

English (US)

```text
Hello {{1}}, your shop {{2}} is registered with Scrapwale. Our team checks your KYC documents before you can receive pickups. Please make sure all your documents are uploaded in the Scrapwale Vendor app.
```

Hindi

```text
नमस्ते {{1}}, आपकी दुकान {{2}} Scrapwale पर रजिस्टर हो गई है। पिकअप मिलने से पहले हमारी टीम आपके KYC दस्तावेज़ जाँचती है। कृपया देख लें कि Scrapwale Vendor ऐप में आपके सभी दस्तावेज़ अपलोड हैं।
```

Sample values: `{{1}}` Ravi · `{{2}}` Sharma Scrap Shop

## 5. `vendor_kyc_verified`

Vendor, when an admin approves their KYC.

Category: Utility. Header: none.

English (US)

```text
Hello {{1}}, the KYC documents for {{2}} are verified. Open the Scrapwale Vendor app to go online and receive pickups.
```

Hindi

```text
नमस्ते {{1}}, {{2}} के KYC दस्तावेज़ सत्यापित हो गए हैं। ऑनलाइन होने और पिकअप पाने के लिए Scrapwale Vendor ऐप खोलें।
```

Sample values: `{{1}}` Ravi · `{{2}}` Sharma Scrap Shop

## 6. `vendor_subscription_pending`

Vendor, one message each time a trial or plan runs out unpaid.

Category: Utility. Header: none.

English (US)

```text
Hello {{1}}, the Scrapwale plan for {{2}} ended on {{3}} and the subscription payment is pending. You may stop receiving new pickups until it is paid. Pickups you already have are not affected. You can see your plan in the Scrapwale Vendor app.
```

Hindi

```text
नमस्ते {{1}}, {{2}} का Scrapwale प्लान {{3}} को खत्म हो गया है और सब्सक्रिप्शन का भुगतान बाकी है। भुगतान होने तक नए पिकअप मिलने बंद हो सकते हैं। जो पिकअप आपके पास पहले से हैं, उन पर असर नहीं होगा। अपना प्लान Scrapwale Vendor ऐप में देखें।
```

Sample values: `{{1}}` Ravi · `{{2}}` Sharma Scrap Shop · `{{3}}` 22 Dec 2026

## 7. `vendor_order_assigned`

Vendor, when an admin assigns them an order in the CRM.

Category: Utility. Header: none.

English (US)

```text
Hello {{1}}, Scrapwale has assigned a pickup to you.

Order: {{2}}
Area: {{3}}
Items: {{4}}
Pickup time: {{5}}

Open the Scrapwale Vendor app for the address and details.
```

Hindi

```text
नमस्ते {{1}}, Scrapwale ने आपको एक पिकअप सौंपा है।

ऑर्डर: {{2}}
इलाका: {{3}}
सामान: {{4}}
पिकअप का समय: {{5}}

पता और जानकारी के लिए Scrapwale Vendor ऐप खोलें।
```

Sample values: `{{1}}` Ravi · `{{2}}` SW-24200 · `{{3}}` Rohini 110085 · `{{4}}` Newspaper 10 kg, Iron 5 kg · `{{5}}` As soon as possible

## 8. `admin_order_assigned`

Admin WhatsApp number (CRM Settings > Alerts), when an admin assigns an order to a vendor.

Category: Utility. Header: none.

English (US)

```text
An admin has assigned an order.

Order: {{1}}
Vendor: {{2}}
Area: {{3}}
Items: {{4}}
Assigned by: {{5}}

See the order in the Scrapwale CRM for details.
```

Sample values: `{{1}}` SW-24200 · `{{2}}` Sharma Scrap Shop · `{{3}}` Rohini 110085 · `{{4}}` Newspaper 10 kg, Iron 5 kg · `{{5}}` Amit
