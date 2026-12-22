// The WhatsApp templates behind the account messages. Meta only sends text it has approved, so these must match WhatsApp Manager word for word:
// changing a body here changes nothing until the same change is approved there. `sample` is what to type as example values.
export interface WaTemplate { header?: 'DOCUMENT'; en: string; hi: string; sample: string[] }

export const WA_TEMPLATES = {
  customer_welcome: {
    en: 'Hello {{1}}, your Scrapwale account is ready. You can book a scrap pickup in the app, and updates about your pickups will come to this WhatsApp number.',
    hi: 'नमस्ते {{1}}, आपका Scrapwale अकाउंट तैयार है। आप ऐप में कबाड़ पिकअप बुक कर सकते हैं, और आपके पिकअप की जानकारी इसी WhatsApp नंबर पर आएगी।',
    sample: ['Asha'],
  },
  customer_order_placed: {
    en: 'Hello {{1}}, we have received your pickup request.\n\nOrder: {{2}}\nItems: {{3}}\nPickup time: {{4}}\nAddress: {{5}}\nEstimated value: {{6}}\n\nThe final amount depends on the weight measured at your door. The vendor pays you directly.',
    hi: 'नमस्ते {{1}}, हमें आपका पिकअप अनुरोध मिल गया है।\n\nऑर्डर: {{2}}\nसामान: {{3}}\nपिकअप का समय: {{4}}\nपता: {{5}}\nअनुमानित कीमत: {{6}}\n\nअंतिम रकम आपके दरवाज़े पर हुई तौल पर निर्भर करेगी। वेंडर आपको सीधे भुगतान करता है।',
    sample: ['Asha', 'SW-24200', 'Newspaper 10 kg, Iron 5 kg', 'As soon as possible', 'B-12, Sector 8, Rohini 110085', '₹250'],
  },
  customer_order_completed: {
    header: 'DOCUMENT',
    en: 'Hello {{1}}, your pickup is complete.\n\nOrder: {{2}}\nCollected by: {{3}}\nItems: {{4}}\nTotal paid to you: {{5}}\n\nYour invoice is attached.',
    hi: 'नमस्ते {{1}}, आपका पिकअप पूरा हो गया है।\n\nऑर्डर: {{2}}\nवेंडर: {{3}}\nसामान: {{4}}\nआपको मिली कुल रकम: {{5}}\n\nआपका इनवॉइस साथ में है।',
    sample: ['Asha', 'SW-24200', 'Sharma Scrap Shop', 'Newspaper 11 kg, Iron 5.5 kg', '₹275'],
  },
  vendor_welcome: {
    en: 'Hello {{1}}, your shop {{2}} is registered with Scrapwale. Our team checks your KYC documents before you can receive pickups. Please make sure all your documents are uploaded in the Scrapwale Vendor app.',
    hi: 'नमस्ते {{1}}, आपकी दुकान {{2}} Scrapwale पर रजिस्टर हो गई है। पिकअप मिलने से पहले हमारी टीम आपके KYC दस्तावेज़ जाँचती है। कृपया देख लें कि Scrapwale Vendor ऐप में आपके सभी दस्तावेज़ अपलोड हैं।',
    sample: ['Ravi', 'Sharma Scrap Shop'],
  },
  vendor_kyc_verified: {
    en: 'Hello {{1}}, the KYC documents for {{2}} are verified. Open the Scrapwale Vendor app to go online and receive pickups.',
    hi: 'नमस्ते {{1}}, {{2}} के KYC दस्तावेज़ सत्यापित हो गए हैं। ऑनलाइन होने और पिकअप पाने के लिए Scrapwale Vendor ऐप खोलें।',
    sample: ['Ravi', 'Sharma Scrap Shop'],
  },
  vendor_subscription_pending: {
    en: 'Hello {{1}}, the Scrapwale plan for {{2}} ended on {{3}} and the subscription payment is pending. You may stop receiving new pickups until it is paid. Pickups you already have are not affected. You can see your plan in the Scrapwale Vendor app.',
    hi: 'नमस्ते {{1}}, {{2}} का Scrapwale प्लान {{3}} को खत्म हो गया है और सब्सक्रिप्शन का भुगतान बाकी है। भुगतान होने तक नए पिकअप मिलने बंद हो सकते हैं। जो पिकअप आपके पास पहले से हैं, उन पर असर नहीं होगा। अपना प्लान Scrapwale Vendor ऐप में देखें।',
    sample: ['Ravi', 'Sharma Scrap Shop', '22 Dec 2026'],
  },
  vendor_order_assigned: {
    en: 'Hello {{1}}, Scrapwale has assigned a pickup to you.\n\nOrder: {{2}}\nArea: {{3}}\nItems: {{4}}\nPickup time: {{5}}\n\nOpen the Scrapwale Vendor app for the address and details.',
    hi: 'नमस्ते {{1}}, Scrapwale ने आपको एक पिकअप सौंपा है।\n\nऑर्डर: {{2}}\nइलाका: {{3}}\nसामान: {{4}}\nपिकअप का समय: {{5}}\n\nपता और जानकारी के लिए Scrapwale Vendor ऐप खोलें।',
    sample: ['Ravi', 'SW-24200', 'Rohini 110085', 'Newspaper 10 kg, Iron 5 kg', 'As soon as possible'],
  },
  /** Only ever sent in English, to the Admin WhatsApp number. */
  admin_order_assigned: {
    en: 'An admin has assigned an order.\n\nOrder: {{1}}\nVendor: {{2}}\nArea: {{3}}\nItems: {{4}}\nAssigned by: {{5}}\n\nSee the order in the Scrapwale CRM for details.',
    hi: '',
    sample: ['SW-24200', 'Sharma Scrap Shop', 'Rohini 110085', 'Newspaper 10 kg, Iron 5 kg', 'Amit'],
  },
} as const satisfies Record<string, WaTemplate>;
export type WaTemplateName = keyof typeof WA_TEMPLATES;

export const paramCount = (body: string) => new Set(body.match(/\{\{\d+\}\}/g) ?? []).size;
