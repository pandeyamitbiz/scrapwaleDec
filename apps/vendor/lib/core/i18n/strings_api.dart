import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../data/auth_api.dart';
import 'strings.dart';

/// Strings for the screens that talk to the server.
const _strings = <String, Map<String, String>>{
  'en': {
    'addrE': 'Enter your shop address.',
    'stTrial': 'Free trial',
    'stActive': 'Active',
    'stEnded': 'Ended',
    'payWeb': 'You pay on a secure page in your browser. Come back here afterwards and your plan updates.',
    'netE': 'No internet, or our server cannot be reached. Check your connection and try again.',
    'planUntil': '{p} · until {d}',
    'planOn': '{p}',
    'kmAway': '{n} km away',
    'estAmt': 'Est. {a}',
    'ourRate': 'Scrapwale pays {a} per kg in your area',
    'noOurRate': 'No Scrapwale price for your area yet',
    'ratesInfo': 'This is your own price list. At pickup you pay the customer the Scrapwale price for that area.',
    'fixedRate': 'Scrapwale price for this area. It cannot be changed.',
    'noRate': 'No price for this item in this area',
    'addrL': 'Shop address',
    'addrPh': 'Shop number, street, area',
    'pinL': 'Shop pincode',
    'pinE': 'Enter a pincode we serve',
    'pinsL': 'Pincodes you will pick up from',
    'pinsE': 'Pick at least one pincode',
    'typeL': 'Your business type',
    'indiv': 'Individual',
    'bizType': 'Registered business',
    'upiL': 'UPI ID',
    'upiH': 'Used by our team for refunds and support',
    'upiE': 'Enter a UPI ID like name@bank',
    'docT': 'Your documents',
    'docB': 'Clear photos, taken in good light. Our team checks each one.',
    'doc_selfie': 'Your photo',
    'doc_id_proof': 'Photo ID (masked Aadhaar, Voter ID or driving licence)',
    'doc_pan': 'PAN card',
    'doc_shop_photo': 'Shop front, cart or vehicle',
    'doc_gst_cert': 'GST certificate',
    'doc_business_proof': 'Business proof (Udyam, shop or trade licence)',
    'docAdd': 'Add photo',
    'docRepl': 'Replace',
    'docSent': 'Already sent',
    'docMissing': 'Add all the documents to continue',
    'sDocs': 'Documents',
    'docN': '{n} added',
    'couponL': 'Have a coupon code?',
    'couponPh': 'Enter code',
    'couponGo': 'Apply code',
    'couponOk': 'Done. Your plan now runs until {d}.',
    'payNa': 'Online payment is not available yet. Use a coupon code or contact support.',
    'yearly': 'Yearly',
    'monthly': 'Monthly',
  },
  'hi': {
    'netE': 'इंटरनेट नहीं है, या हमारा सर्वर नहीं मिल रहा। कनेक्शन जाँचें और फिर कोशिश करें।',
    'planUntil': '{p} · {d} तक',
    'planOn': '{p}',
    'kmAway': '{n} किमी दूर',
    'estAmt': 'अनुमान {a}',
    'ourRate': 'आपके इलाके में स्क्रैपवाले का भाव {a} प्रति किलो',
    'noOurRate': 'आपके इलाके का स्क्रैपवाले भाव अभी नहीं है',
    'ratesInfo': 'यह आपकी अपनी रेट लिस्ट है। पिकअप पर आप ग्राहक को उस इलाके का स्क्रैपवाले भाव देते हैं।',
    'fixedRate': 'इस इलाके का स्क्रैपवाले भाव। इसे बदला नहीं जा सकता।',
    'noRate': 'इस इलाके में इस सामान का भाव नहीं है',
    'addrL': 'दुकान का पता',
    'addrPh': 'दुकान नंबर, गली, इलाका',
    'pinL': 'दुकान का पिनकोड',
    'pinE': 'ऐसा पिनकोड डालें जहाँ हमारी सेवा है',
    'pinsL': 'किन पिनकोड से पिकअप करेंगे',
    'pinsE': 'कम से कम एक पिनकोड चुनें',
    'typeL': 'आपका बिज़नेस प्रकार',
    'indiv': 'व्यक्तिगत',
    'bizType': 'रजिस्टर्ड बिज़नेस',
    'upiL': 'UPI ID',
    'upiH': 'रिफ़ंड और सहायता के लिए हमारी टीम इस्तेमाल करती है',
    'upiE': 'name@bank जैसी UPI ID डालें',
    'docT': 'आपके दस्तावेज़',
    'docB': 'अच्छी रोशनी में साफ़ फ़ोटो लें। हमारी टीम हर एक को जाँचती है।',
    'doc_selfie': 'आपकी फ़ोटो',
    'doc_id_proof': 'पहचान पत्र (मास्क्ड आधार, वोटर ID या ड्राइविंग लाइसेंस)',
    'doc_pan': 'PAN कार्ड',
    'doc_shop_photo': 'दुकान, ठेला या गाड़ी',
    'doc_gst_cert': 'GST सर्टिफ़िकेट',
    'doc_business_proof': 'बिज़नेस प्रमाण (उद्यम, दुकान या ट्रेड लाइसेंस)',
    'docAdd': 'फ़ोटो जोड़ें',
    'docRepl': 'बदलें',
    'docSent': 'पहले ही भेजा गया',
    'docMissing': 'आगे बढ़ने के लिए सभी दस्तावेज़ जोड़ें',
    'sDocs': 'दस्तावेज़',
    'docN': '{n} जोड़े',
    'couponL': 'कूपन कोड है?',
    'couponPh': 'कोड डालें',
    'couponGo': 'कोड लगाएँ',
    'couponOk': 'हो गया। आपका प्लान अब {d} तक चलेगा।',
    'payNa': 'ऑनलाइन भुगतान अभी उपलब्ध नहीं है। कूपन कोड लगाएँ या सहायता से संपर्क करें।',
    'stTrial': 'मुफ़्त ट्रायल',
    'stActive': 'चालू',
    'stEnded': 'खत्म',
    'payWeb': 'भुगतान आपके ब्राउज़र के सुरक्षित पेज पर होता है। बाद में यहाँ लौटें, आपका प्लान अपडेट हो जाएगा।',
    'yearly': 'सालाना',
    'monthly': 'मासिक',
    'addrE': 'दुकान का पता डालें।',
  },
};

extension TrApi on WidgetRef {
  String ta(String key, [Map<String, Object> args = const {}]) {
    final lang = watch(langProvider);
    var s = _strings[lang]?[key] ?? _strings['en']![key] ?? tr(lang, key); // app strings too
    args.forEach((k, v) => s = s.replaceAll('{$k}', '$v'));
    return s;
  }

  /// What to tell the vendor when a request failed. The server's messages are written for them.
  String errText(Object error) {
    if (error is ApiException) {
      if (error.status == 0) return read(langProvider) == 'hi' ? _strings['hi']!['netE']! : _strings['en']!['netE']!;
      if (error.message.isNotEmpty) return error.message;
    }
    return tr(read(langProvider), 'errT');
  }
}
