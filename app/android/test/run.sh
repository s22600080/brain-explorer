#!/usr/bin/env bash
# 켜져 있는 에뮬레이터에서: ① 시험용 앱으로 전체 확인 ② 실제로 올릴 앱(코드 줄인 것)이 켜지는지 확인
set -u
HERE=$(dirname "$0"); OUT=$1; APKS=$2; PKG=kr.brainexplorer.app; mkdir -p "$OUT"
adb root; adb wait-for-device; sleep 3
# 막 켜진 가상 기기는 구글 앱 갱신으로 바빠서 화면이 멈춘다. 필요 없는 것을 끄고 잠잠해질 때까지 기다린다.
adb shell settings put global hide_error_dialogs 1
for p in com.android.vending com.google.android.googlequicksearchbox com.google.android.youtube com.google.android.apps.photos; do adb shell pm disable-user --user 0 $p >/dev/null 2>&1; done
for i in $(seq 1 36); do sleep 5; l=$(adb shell cat /proc/loadavg | cut -d. -f1); [ "${l:-9}" -lt 3 ] && break; done; echo "load $l"
adb install -r "$APKS"/debug.apk || exit 1
node "$HERE/device.mjs" "$OUT"; r=$?
adb logcat -d > "$OUT/logcat.txt"
adb uninstall $PKG >/dev/null
BT=$(ls -d "$ANDROID_HOME"/build-tools/* | sort -V | tail -1)
keytool -genkeypair -keystore /tmp/t.jks -storepass android -alias t -keyalg RSA -validity 10 -dname CN=test 2>/dev/null
"$BT/zipalign" -f 4 "$APKS/release-unsigned.apk" /tmp/r.apk && "$BT/apksigner" sign --ks /tmp/t.jks --ks-pass pass:android /tmp/r.apk
adb logcat -c; adb install /tmp/r.apk || exit 1
adb shell am start -W -n $PKG/.MainActivity
say() { echo "$1" | tee -a "$OUT/report.txt"; }
ok=; for i in 1 2 3 4 5 6; do sleep 3; adb shell uiautomator dump /sdcard/u.xml >/dev/null; if adb shell cat /sdcard/u.xml | grep -q "누가 할 건가요"; then ok=1; break; fi; done
adb exec-out screencap -p > "$OUT/99-release.png"
if [ $ok ]; then say "통과  올릴 앱이 켜진다"; else say "실패  올릴 앱의 첫 화면"; r=1; fi
if adb logcat -d -b crash | grep -q $PKG; then say "실패  올릴 앱이 꺼졌다"; r=1; fi
exit $r
