import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'strings.dart';

/// Strings for navigation, location proof and the map picker.
const _geo = <String, Map<String, String>>{
  'en': {
    'navBtn': 'Navigate',
    'navFail': 'Could not open Google Maps. The address was copied.',
    'navNoPin': 'The customer has not pinned a location. Opening a search for the address.',
    'nearNote': 'You can mark "Reached" and "Paid" only at the customer\'s address (within {m} m).',
    'locChecking': 'Checking your location…',
    'locOff': 'Turn on location (GPS) to continue.',
    'locDenied': 'Location permission is off. Allow it in Settings to continue.',
    'locFail': 'Could not get your location. Move to an open spot and try again.',
    'locWeak': 'Your GPS signal is weak (±{a} m). Move to an open spot and try again.',
    'locMock': 'A fake location app is on. Turn it off and try again.',
    'locFar': 'You are {d} from the customer\'s address. Go to the address and try again.',
    'locOpenSettings': 'Open settings',
    'shotTitle': 'Photos with location',
    'shotNote': 'Each photo is stamped with the time and GPS location. Camera only.',
    'shotCam': 'Camera permission is off. Turn it on in Settings.',
    'shotTaken': 'Photo saved with time and location.',
    'mpSearch': 'Search shop, street or area',
    'mpHere': 'Your shop is here',
    'mpMove': 'Move the map to place the pin',
    'mpLocate': 'My location',
    'mpUse': 'Confirm and continue',
    'mpDetailL': 'Shop no., floor, landmark (optional)',
    'mpServed': 'We pick up in {p}',
    'mpNotServed': 'We do not serve {p} yet. You can still save the address and choose a pincode we serve.',
    'mpSearching': 'Searching…',
    'mpGpsDenied': 'Allow location to start from where you are.',
    'mpGpsOff': 'Location is off. Turn it on to find your shop quickly.',
    'mpAcc': 'Accurate to {a} m',
    'mpPinL': 'Pincode',
  },
  'hi': {
    'navBtn': 'रास्ता दिखाएँ',
    'navFail': 'Google Maps नहीं खुल सका। पता कॉपी कर लिया गया है।',
    'navNoPin': 'ग्राहक ने लोकेशन पिन नहीं की है। पते की खोज खोल रहे हैं।',
    'nearNote': '"पहुँच गए" और "भुगतान हो गया" सिर्फ़ ग्राहक के पते पर (अधिकतम {m} मीटर) दबा सकते हैं।',
    'locChecking': 'आपकी लोकेशन जाँची जा रही है…',
    'locOff': 'आगे बढ़ने के लिए लोकेशन (GPS) चालू करें।',
    'locDenied': 'लोकेशन की अनुमति बंद है। आगे बढ़ने के लिए सेटिंग्स में चालू करें।',
    'locFail': 'आपकी लोकेशन नहीं मिल सकी। खुली जगह पर जाकर फिर कोशिश करें।',
    'locWeak': 'GPS सिग्नल कमज़ोर है (±{a} मीटर)। खुली जगह पर जाकर फिर कोशिश करें।',
    'locMock': 'नकली लोकेशन ऐप चालू है। उसे बंद करके फिर कोशिश करें।',
    'locFar': 'आप ग्राहक के पते से {d} दूर हैं। पते पर पहुँचकर फिर कोशिश करें।',
    'locOpenSettings': 'सेटिंग्स खोलें',
    'shotTitle': 'लोकेशन वाली फ़ोटो',
    'shotNote': 'हर फ़ोटो पर समय और GPS लोकेशन छपी होती है। सिर्फ़ कैमरे से।',
    'shotCam': 'कैमरे की अनुमति बंद है। सेटिंग्स में चालू करें।',
    'shotTaken': 'फ़ोटो समय और लोकेशन के साथ सेव हुई।',
    'mpSearch': 'दुकान, सड़क या इलाका खोजें',
    'mpHere': 'आपकी दुकान यहाँ है',
    'mpMove': 'पिन लगाने के लिए नक्शा खिसकाएँ',
    'mpLocate': 'मेरी लोकेशन',
    'mpUse': 'पक्का करें और आगे बढ़ें',
    'mpDetailL': 'दुकान नंबर, मंज़िल, लैंडमार्क (वैकल्पिक)',
    'mpServed': 'हम {p} में पिकअप करते हैं',
    'mpNotServed': 'हम अभी {p} में सेवा नहीं देते। आप पता सेव करके हमारा कोई पिनकोड चुन सकते हैं।',
    'mpSearching': 'खोज रहे हैं…',
    'mpGpsDenied': 'अपनी जगह से शुरू करने के लिए लोकेशन की अनुमति दें।',
    'mpGpsOff': 'लोकेशन बंद है। दुकान जल्दी खोजने के लिए चालू करें।',
    'mpAcc': '{a} मीटर तक सटीक',
    'mpPinL': 'पिनकोड',
  },
};

String geoStr(String lang, String key, [Map<String, Object> args = const {}]) {
  var s = _geo[lang]?[key] ?? _geo['en']![key] ?? tr(lang, key);
  args.forEach((k, v) => s = s.replaceAll('{$k}', '$v'));
  return s;
}

extension TrGeo on WidgetRef {
  String tg(String key, [Map<String, Object> args = const {}]) => geoStr(watch(langProvider), key, args);
}
