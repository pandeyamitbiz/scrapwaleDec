# App-specific R8 keep rules. Flutter and the plugins ship their own.

# Local notifications (scheduled/serialised notifications use gson reflection)
-keep class com.dexterous.flutterlocalnotifications.** { *; }
