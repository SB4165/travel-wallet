# Task Log

## [2026-11-03 23:10] Travel Wallet PWA 초기 구축 및 배포
- **Instruction**: 개인 여행 웹/앱(GitHub). 탭 3개 — 지갑(VND 1,000~500,000 지폐별 수량, 상/하단 총액), 계산(+/−/할인%/총액, 실시간 VND→KRW 환산), 일정(구글 시트 '푸꾸옥' 탭을 전체/일별로 보기 좋게, 이미지 다운로드, 시트 수정 시 실시간 반영). GitHub 업로드까지.
- **Changes**: Repo `SB4165/travel-wallet` (public) 생성. `index.html`, `style.css`, `app.js`, `sw.js`, `manifest.webmanifest`, `icon.svg`, `.nojekyll`, `README.md`, `task_log.md` 추가. 시트 CSV는 gviz(`tqx=out:csv&headers=0`) 우선, `export?format=csv` 폴백. 환율 open.er-api.com → jsdelivr currency-api 폴백, 수동 입력 지원. html2canvas(cdnjs 1.4.1) 지연 로드로 PNG 저장.
- **Result & Status**: 로컬 Playwright 테스트 통과(지갑 합계, 계산 (350000+120000)×0.9=423000, 일정 파싱/렌더, JS 에러 0). GitHub Pages 활성화는 MCP 미지원 → 사용자 설정 필요 시 Settings › Pages › main/(root).

## [2026-11-03 23:20] GitHub Pages 배포 및 라이브 검증
- **Instruction**: Pages 활성화 후 실사이트 검증 (사용자 GitHub 로그인, 시트 공개 전환 완료)
- **Changes**: Settings › Pages › Deploy from branch `main` / `(root)` 저장. 코드 변경 없음.
- **Result & Status**: Success — https://sb4165.github.io/travel-wallet/ 라이브. 환율(1,000₫=52.25원) 로드, 시트 실시간 연동(6개 일정 컬럼, 11/8 선택1/선택2, 메모 2건) 확인, html2canvas 전체 일정 PNG 3784×1656 생성 확인. 참고: 최초 시트 읽기 성공은 브라우저 Google 로그인 쿠키 때문이었음 → 공개 공유 필수.

## [2026-11-03 23:45] v2: 결제 탭·지갑 저장·레이아웃/아이콘 개선
- **Instruction**: 지갑 우측 글자 잘림 수정, 지갑 저장 기능, 지갑 옆 4번째 '결제' 탭(입력 시 지갑 자동 차감), 탭/앱 아이콘 교체(비행기, 어울리는 배경).
- **Changes**: `index.html`(color-scheme 메타로 삼성 인터넷 강제 다크 차단, 결제 탭, SVG 탭 아이콘, 저장 버튼, 계산→결제 버튼), `style.css`(지갑 행 72px/축소 스테퍼/소계 줄바꿈, 결제 UI), `app.js`(saveWallet/renderSaved, 결제 모듈: DP 기반 최소 초과 지폐 추천+그리디 거스름, 수동 수정, 차감/삭제 원복, 기록별 환율 저장), `icon.svg`(하늘 그라데이션+흰 비행기), `sw.js` 캐시 tw-v2, manifest, README.
- **Result & Status**: Playwright 360px 테스트 통과 — 지갑 행 오버플로 없음, 345,000₫ 현금 결제 시 500k 지불/155k 거스름 차감 후 삭제 시 원복, 현금 부족 경고, 다크모드 확인, JS 에러 0. 저장 버튼 클릭 가림 버그(z-index) 발견·수정.

## [2026-11-03 23:55] v3: 라이트모드 고정·환율 100동 기준
- **Instruction**: 결제 내역 자동 저장 여부 확인, 모바일 라이트모드 고정, 환율 표시/입력을 100동 기준으로.
- **Changes**: `style.css` 다크 테마 media query 제거(`:root{color-scheme:light}` 유지, `<meta color-scheme="light dark">` 유지로 삼성 인터넷 강제 다크 차단). `app.js` 환율 표시 `100₫ = x원`, 수동 환율 키 `tw.rateManual100`(기존 1,000동 기준 값 ÷10 자동 이관), 반올림 보정. `index.html` 수동 입력 라벨 100동. `sw.js` 캐시 tw-v3.
- **Result & Status**: 결제 내역은 `tw.pays`로 기록/삭제 시 자동 저장(변경 없음). Playwright: 다크 시스템에서도 배경 라이트, 레거시 60원/1,000동 → 6.00원/100동 변환, 자동 환율 100₫=5.23원, JS 에러 0.

## [2026-11-04 00:20] v4: 원화 결제·충전/환전 탭·지폐별 원화 표시
- **Instruction**: 결제 탭에 원화 결제 입력 추가, 충전/환전 탭 추가(ATM 출금 xxx동 / 5만원권 환전 = xxx동, 지폐 단위별 장수 입력, 지갑 연동), 지갑 지폐 단위 아래 원화 금액 표시.
- **Changes**: `index.html`(결제 통화 선택 ₫/₩, 원화 합계 줄, 충전 탭 + 탭바 5개), `style.css`(cur-seg, kv/charge UI), `app.js`(결제 cur 필드·원화 기록은 지갑 차감 없음·합계 분리, 충전 모듈 `tw.charges`: 금액→그리디 지폐 채움·장수 수정 시 금액 동기화·ATM 원화청구액/수수료·환전 5만/1만원권 장수·적용 환율/시장 대비 %·기록 시 지갑 지폐 추가·삭제 시 차감, 지갑 `.bill-krw` 지폐별 원화). 버그 수정: 일정 탭 `.seg-btn` 핸들러가 결제/충전 세그 버튼에도 바인딩되어 현금·카드 동시 활성/planMode 오염 → `#view-plan` 범위로 한정 + planMode 검증. `sw.js` tw-v4, README.
- **Result & Status**: Playwright 360px — ATM 3,000,000₫/160,000원 → 100₫=5.33원(+1.6%), 지폐 수정 시 금액 동기화, 환전 5만원×4 → 3,800,000₫ 100₫=5.26원, 원화 결제 45,000원 차감 없음·합계 표시, 충전 삭제 시 지갑 원복, 지갑 오버플로 없음, JS 에러 0.

## [2026-11-04 00:45] v5: 회화 탭 추가
- **Instruction**: 마지막 탭으로 회화 추가, 첨부 이미지의 회화를 카테고리별로 정리(한국인이 잘 안 쓰는 말 제외).
- **Changes**: 신규 `phrases.js`(5개 카테고리 45문장 데이터, 카테고리 칩·검색(성조 무시)·탭 시 전체화면 표시·speechSynthesis vi 음성 있을 때만 듣기 버튼), 신규 `phrases.css`(6탭 바 축소, 카드/★중요/오버레이). `index.html`(회화 섹션·오버레이·탭·스크립트/스타일 링크), `sw.js` tw-v5 + 셸에 신규 파일 추가, README. 제외: 중복(얼마예요·카드 결제, 마사지 괜찮아요/조금 약하게)과 저빈도(네 Vâng, 여기는 괜찮아요, 조금만 더 해주세요, 이거 안 들어가게). app.js 변경 없음.
- **Result & Status**: Playwright 360px — 45문장/6칩, 검색 'cay' 3건·'고수' 1건, 마사지 13건, 오버레이 표시/닫기, 6탭 넘침 없음, 결제 세그 정상, JS 에러 0. 업로드 검증 중 phrases.js 발음 오타 5건(전송 시 발생) 발견 → 재업로드로 수정, 원격=로컬 일치 확인.

## [2026-11-05 01:00] v6: 앱 내 일정 편집·날짜별 요약 자동 생성
- **Instruction**: 일정표를 웹/모바일에서 수정 가능하게(앱 안 편집 방식 선택). 추가: 날짜 옆 요약이 예전 내용 → 하루 일정에서 자동 요약.
- **Changes**: 신규 `editor.js`(✎ 편집/⚙ 설정 버튼 주입, 날짜별 테마·요약·상세 원문 편집 + 삽입 도우미 + 실시간 미리보기, Apps Script 웹앱 POST(text/plain, 토큰), 설정·연결 테스트·코드 복사), `editor.css`, `gas/Code.gs`(토큰 검증, LockService, 기존값 비교→불일치 시 내용으로 셀 탐색, 0/2건 이상이면 충돌 거부), 신규 `summary.js`(dayHead 재정의: 테마 + 이벤트 제목에서 이동/휴식 등 제외한 장소 최대 5개 자동 요약, 없으면 시트 요약 사용). `index.html`(링크/스크립트), `sw.js` tw-v6, README. app.js 변경 없음.
- **Result & Status**: Code.gs 모의 시트 테스트(토큰 오류, ping, 정확 위치, 오프셋 탐색, 충돌, 빈 셀) 통과. Playwright: 설정/연결 테스트, 11/8 선택1 편집 → POST row/col/oldValue 정확, 미리보기·닫힘, 360px 헤더 한 줄. 요약 예: 11/6 → 수영, 냐항센, 루이스파, 빈산, LOCA - Night Market. 실제 Apps Script 배포·저장은 사용자 설정 후 확인 필요.

## [2026-11-05 01:15] v6.1: 편집 설정 간소화(비밀번호 자동 삽입)
- **Instruction**: Apps Script 설정을 대신 해달라는 요청(비밀번호 지정). 브라우저(앱 내/Chrome 확장) 미연결 + 비밀번호 대리 입력 불가 → 사용자 선택: 설정 간소화.
- **Changes**: `editor.js` 설정 단계 4단계로 재구성, 비밀번호 입력 후 '코드 복사' 시 Code.gs의 TOKEN 자리에 자동 삽입(따옴표·역슬래시 차단, 미입력 시 안내), `editor.css` 버튼 간격, `sw.js` tw-v7. 비밀번호 값은 repo·로그에 저장하지 않음.
- **Result & Status**: Playwright — 미입력 경고, 테스트 비밀번호 삽입 확인, 복사된 코드로 모의 GAS ping 성공, 기존 편집 테스트 회귀 통과. 실제 배포는 사용자 진행 필요.

## [2026-11-05 01:40] Apps Script 웹앱 설치·배포 (브라우저 대행)
- **Instruction**: 편집용 Apps Script 설정 대행 요청.
- **Changes**: 사용자 Google 계정에 독립 프로젝트 '여행지갑 일정 편집' 생성(시트 메뉴의 새 창이 차단되어 script.google.com에서 생성, `SpreadsheetApp.openById(SHEET_ID)` 사용). 비밀번호는 대리 입력 불가 → TOKEN 자리표시자 유지 + 최초 연결 비밀번호를 ScriptProperties에 고정(TOFU) 방식. 웹 앱 배포(실행: 나, 액세스: 모든 사용자), 권한 승인은 사용자가 직접 클릭. repo의 gas/Code.gs는 아직 기존(TOKEN 상수) 버전.
- **Result & Status**: 배포 응답 확인(토큰 없는 요청 → 비밀번호 오류 응답), 사용자 앱에서 연결 테스트 성공. 실제 셀 저장은 사용자 첫 편집으로 확인 예정.

## [2026-11-05 02:20] v7: 공유 지갑 실시간 동기화 (지갑·결제·충전)
- **Instruction**: 지갑을 다른 사람과 실시간 연동. 사용자 선택: Apps Script 방식(약 5초), 범위 지갑+결제+충전 전부.
- **Changes**: `gas/Code.gs` 전면 갱신(배포본과 통일: `openById(SHEET_ID)`, TOKEN 상수 또는 TOFU 속성 `TOKEN` 폴백(기존 배포본과 같은 키), `action:'sync'` — ops `wd`(지폐 증감, 0 하한)/`pa`·`pd`/`ca`·`cd`, batch id 중복 제거(최근 200), 버전 `w_ver`, 저장소 ScriptProperties(`w_bills`, `w_p:<id>`, `w_c:<id>`) → 공개 시트 미기록). 신규 `sync.js`(store.set 훅 → 기준 상태 대비 diff 전송, 미확인 batch 재전송, 전송 중 로컬 변경 병합, 5초 폴링/가시성·online 즉시, 지수 백오프, 최초 연결 시 공유로 맞추기/내 것 더하기 선택, 포커스 입력 보존), `sync.css`(지갑 탭 상태 바). `editor.js` 내장 GAS 코드 제거 → `gas/Code.gs` 프리페치 후 복사, 설정 안내(업데이트=새 버전, 동행자는 URL·비밀번호만), ping에 지갑 기능 확인. `index.html`, `sw.js` tw-v8(+sync/gas 캐시), README. app.js 변경 없음.
- **Result & Status**: GAS 단위 테스트(토큰, 빈 상태, ops 적용, batch 중복, 음수 하한, 잘못된 키/id 무시, TOFU) 통과. Playwright 2~4기기(모의 GAS): 업로드/참여, 5초 폴링 반영, 현금 결제 차감·삭제 원복 양쪽 일치, 동시 +1 → 2, 충전 반영, 오프라인 변경 1회만 적용, 새로고침 유지, 선택 대화상자, 비밀번호 오류, 360px 넘침 없음, JS 에러 0, 코드 복사 회귀 통과. **Pending**: 사용자가 Apps Script에 새 코드 붙여넣기 + 새 버전 배포 필요.

## [2026-11-05 02:40] Apps Script 새 코드 붙여넣기 (브라우저 대행, 배포 미완료)
- **Instruction**: 공유 지갑용 Apps Script 업데이트 대행.
- **Changes**: PC Chrome으로 '여행지갑 일정 편집' Code.gs를 repo 최신본으로 교체·저장(길이·체크섬 일치). 배포본의 비밀번호 저장 키가 `TOKEN`이라 새 코드도 같은 키로 수정(repo 반영). '새 버전 배포'는 브라우저 응답 멈춤으로 미완료.
- **Result & Status**: 보류 → Firebase 방식 전환으로 불필요. 일정 편집은 기존 배포 버전으로 계속 동작.

## [2026-12-25 14:00] Firebase 프로젝트 생성 (브라우저 대행)
- **Instruction**: 누구나 쓰는 앱으로 — 사용자 간 실시간 연동 + 앱 자체 일정. 결정: Firebase, 여행별 통화, 가입 없이 시작 + Google 선택. 이후 "모든 속도 0.1초" → DB를 Realtime Database(싱가포르)로 변경.
- **Changes**: 프로젝트 `travel-wallet-22f57`(Spark 무료, 애널리틱스 끔) 생성, 웹 앱 `travel-wallet-web` 등록·설정값 확보(약관 동의는 사용자 클릭).
- **Result & Status**: 남은 콘솔 설정 — 익명·Google 로그인 사용, 승인 도메인 `sb4165.github.io`, RTDB(asia-southeast1) 생성, `database.rules.json` 게시. 브라우저 연결 끊김으로 대기.

## [2026-12-25 14:30] v8: 여행 공유 + 실시간 동기화 (Firebase RTDB, 1-A)
- **Instruction**: 계획 1-A(서버 + 여행 공유), 모든 속도 0.1초 목표.
- **Changes**: 신규 `cloud.js`(로컬 우선: 즉시 화면·기기 저장 → 영구 대기열로 백그라운드 전송, 멱등 쓰기 — 지갑은 증감 기록 `wl` 합계·결제/충전과 같은 키로 묶어 중복 원복 방지, 기록은 id별, 미확인 작업 겹쳐 보기로 깜빡임 없음; 여행 생성·전환·이름 변경·나가기(방장 승계)/삭제, 22자 초대 코드 링크 `#j=`·QR·재발급, 익명 + Google 연결(기존 계정이면 여행·방장 권한 이전 후 전환), 로그아웃, 백그라운드 1분 후 연결 해제, 기존 데이터 '푸꾸옥' 여행으로 자동 이전), `trip.js`·`trip.css`(상단 여행 버튼·동기화 점, 여행/초대/참여 시트, 새 버전 안내), `database.rules.json`(멤버만 읽기·쓰기, 초대 코드로만 참여, 방장 전용 작업, 검증), `config.js`(공개 웹 설정값), Firebase SDK 13.5.1은 공식 CDN에서 불러옴(번들은 업로드 검사에서 오탐 → 우회하지 않고 CDN 방식 채택), `vendor/qr.js`. `sw.js` tw-v9 캐시 우선 + 버전 교체 안내, `app.js` 보이는 탭만 렌더·숨은 계산기 강제 레이아웃 제거, `index.html`, `editor.js` 문구 되돌림, `sync.js`/`sync.css` 삭제, README.
- **Result & Status**: 가짜 RTDB(같은 API·권한 검사)로 4기기 테스트 35/35(2회): 이전·업로드, 초대·참여, 다른 기기 반영 89~100ms(편도 40ms 가정), 탭 반응 0.4ms, 결제 차감·삭제 원복 일치, 동시 +1/+1=2, 오프라인 재시작 후 1회만 반영, 여행 전환 1.7ms, Google 연결·계정 합치기, 나가기·삭제, 로그아웃, 규칙 거부 0, JS 오류 0. 첫 화면 40ms(CPU 4배 느림 104ms), 기존 기능 회귀 통과. **Pending**: 콘솔 남은 설정 후 실서버 검증(실측 지연·규칙 침입 시도), 1-B(여행별 통화), 2단계(앱 자체 일정), 3단계(공개 배포 정리).

## [2026-12-25 16:20] v8.1: 속도 개선 — 탭 전환·일정 편집·일정 이미지 (sw tw-v10)
- **Instruction**: "모든 속도 0.1초 이내" (별도 대화). 승인: 일정 이미지 직접 그리기(샘플 확인 후 승인), 공통 속도 개선. 작업 중 다른 대화의 v8 배포를 확인 → 사용자 선택: **v8 기준으로 합치기**(이 대화에서 만든 Firebase REST 동기화는 버림), DB 규칙은 v8 것으로 교체.
- **Changes**: 신규 `planimg.js`(일정 이미지를 캔버스에 직접 그림, 전체/하루, 기존 디자인 유지 → html2canvas 제거; 보고 있는 일정은 0.7초 뒤 미리 만들어 [저장] 즉시 공유). `app.js`: 숨은 탭을 쉬는 시간에 미리 그리고 한 번 배치(`idleWork`), 시트 원본 행 보관(`plan.rows`)·편집 즉시 반영(`applyPlanEdits`/`overlayEdits`), 일별 칩 스크롤은 일정 탭이 보일 때만. `editor.js`: 보관된 시트로 즉시 열고 뒤에서 최신화(입력 전일 때만 교체), 저장은 화면 먼저 반영·창 닫고 셀을 동시에 기록, 실패하면 화면 되돌리고 입력 내용 그대로 다시 열기. `style.css`: 탭 페이드 제거, touch-action, 화면 밖 목록 항목 그리기 생략, 숨은 탭 배치 유지(지원 브라우저만, 미지원은 기존 방식). `index.html` 자산 주소 `?v=10`(새·옛 파일 섞임 방지) + planimg.js, `sw.js` tw-v10, README. Firebase 콘솔: RTDB 생성(asia-southeast1)은 이 대화에서 진행, 규칙은 v8 `database.rules.json`으로 게시.
- **Tests**: CPU 4배 느림 기준 v8 → v8.1: 탭 전환 128ms+페이드 180ms → 40ms, 일정 편집 열기 417 → 1ms, 저장 후 닫힘·화면 반영 2,228/4,165 → 51ms, 이미지 저장 1,714 → 1ms(일정을 보고 있을 때)/468ms(바꾸자마자 누를 때), 재실행 첫 화면 140 → 92ms. 기능 9/9(편집 실패 되돌림, 이미지 파일명·크기, 숨은 탭 높이 0, 390px 넘침 없음, PC·모바일 JS 오류 0). 규칙 게시 후 비로그인 읽기 401 확인.
- **Result & Status**: 배포(3개 커밋, sw.js 마지막). 되돌릴 버전: be5ef3a (tw-v9).
- **Pending**: v8 여행 공유는 Firebase 인증(익명·Google) 사용 + 승인 도메인 설정 전까지 동작 안 함(사용자 결정 필요). 실제 휴대폰 체감 속도·공유 시트(iOS/Android)는 미확인.
