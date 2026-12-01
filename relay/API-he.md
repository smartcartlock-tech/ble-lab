# API לסוכן חיצוני (BLE Lab)

כתובת בסיס: `https://ble-relay.onrender.com` · מפרט OpenAPI: `/openapi.json`
סטטוס: נבדק על מוק בלבד, לא על בקר אמיתי. רק מכשירים שלך.

## איך מחברים סוכן
1. בטלפון פתח `https://ble-relay.onrender.com/g` והתחל שער.
2. תחת "גישת סוכן חיצוני (API)" לחץ **הפעל**. כך מקבלים `token` (בצורה `sid.secret`).
3. תן לסוכן את הכתובת, את `/openapi.json` ואת ה-token (הדבק ישירות בסוכן, לא בצ'אט).
4. הגישה נסגרת לבד כשהטלפון מתנתק או הסשן נגמר (שעתיים). כבוי כברירת מחדל.

כל בקשה: `Authorization: Bearer <token>`. הדוגמאות: `export T=<token>; B=https://ble-relay.onrender.com/agent/v1`

## נקודות קצה
| שיטה | נתיב | מה עושה |
|---|---|---|
| GET | /status | מצב: טלפון/צמתים מחוברים, מי חמוש, תקציב כתיבות |
| GET | /devices | בקרים שנראו בפרסומים ע"י צמתי ESP32 |
| POST | /scan, /advwatch | צומת מבצע סריקה / זרם פרסומים (`{"node":"esp1"}`) |
| POST | /connect, /disconnect | חיבור לבקר ה-target של הצומת (או הטלפון) |
| GET | /gatt | מפת GATT אחרונה |
| POST | /read, /listen, /unlisten | `{"chr":"..."}` קריאה / notify |
| POST | /readall, /listenall, /ping, /mark | קריאה/האזנה לכל, מצב, סימון בלוג |
| GET | /frames?since=N | אירועי הלוג |
| GET | /ops/{id} | כל מה ששייך לבקשה אחת (ack, שגיאה, תוצאת כתיבה) |
| POST | /write-request | **בקשת** כתיבה (ראו למטה) |

תוצאות קריאה/notify מגיעות כפריימים: סקור עם `/frames?since=`.

```
curl -s -H "Authorization: Bearer $T" $B/status
curl -s -X POST -H "Authorization: Bearer $T" -H 'content-type: application/json' -d '{"node":"esp1"}' $B/scan
curl -s -H "Authorization: Bearer $T" $B/devices
curl -s -X POST -H "Authorization: Bearer $T" -H 'content-type: application/json' -d '{"node":"esp1"}' $B/connect
curl -s -X POST -H "Authorization: Bearer $T" -H 'content-type: application/json' -d '{"node":"esp1","chr":"000036f6-0000-1000-8000-00805f9b34fb"}' $B/read
curl -s -H "Authorization: Bearer $T" "$B/frames?since=0"
curl -s -X POST -H "Authorization: Bearer $T" -H 'content-type: application/json' \
  -d '{"node":"esp1","chr":"000036f5-0000-1000-8000-00805f9b34fb","hex":"aa 01","reason":"בדיקה"}' $B/write-request
```

## כתיבה: חוקי הבטיחות (לא ניתנים לעקיפה מהסוכן)
- הסוכן **מבקש** בלבד. הכתיבה רצה רק אם אתה חימשת כתיבה על המכשיר (כפתור בטלפון, או BOOT בלוח), ובטלפון אתה מאשר כל כתיבה בנפרד בחלון אישור. בלי אישור, לא נשלח בייט.
- הסוכן לא יכול לחמש. אין לו נקודת קצה לזה.
- ל-ESP32: כתיבה רק ל-MAC שהוגדר ב-`target`, כתיבה אחת לכל לחיצת BOOT.
- עד 20 כתיבות לסשן, בקשה אחת לכל 10 שניות, עד 20 בייטים, חובה `reason` (מוצג לך). הכל נרשם בלוג עם `via: agent`.
- קוד 403 = לא חמוש/כבוי. 429 = יותר מדי מהר.

## הערות
- Render החינמי נרדם אחרי 15 דקות ללא פעילות (כ-50 שניות התעוררות).
- 8 כשלי אימות מאותה כתובת נועלים אותה ל-5 דקות.
