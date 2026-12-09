# Inline Contracts v7 · Git 기준 계약과 실행 근거

2026-12-09 · main v0.3.1 · design/terminal-ide v0.4.0

## 검토 범위와 설계 결정

[evc의 8개 신규 커밋](https://github.com/shko241125/evc/compare/4362824a92bc0d7fa2745d27611d9f35e63d1dc0...485cb44c0abeacf481c54628124e4d668a57592c)을 대조했다. [v4 계획](https://github.com/shko241125/evc/blob/485cb44c0abeacf481c54628124e4d668a57592c/docs/plan-v4-inline-contracts.md)에서 evc도 InlineContracts v0.3.0의 계약 형식을 채택했다. 두 구현 사이에서 같은 기능을 중복해 성과로 세지 않는다.

| 확인한 변경 | 판단과 구현 순서 | 반례와 합격 조건 |
|---|---|---|
| [contracts.py](https://github.com/shko241125/evc/blob/485cb44c0abeacf481c54628124e4d668a57592c/evc/contracts.py), [test_v4.py](https://github.com/shko241125/evc/blob/485cb44c0abeacf481c54628124e4d668a57592c/tests/test_v4.py) | 1. CLI --against-head에서 HEAD 해시를 한 번 고정하고 그 소스와 계약을 읽는다. 작업 파일과 index의 계약을 각각 검사한다. | add 후 디스크에서 기대값을 되돌려도 index 변경은 검토 대상으로 남는다. 현재 코드가 원계약에 실패하면 종료 1이 우선한다. |
| [policy.py](https://github.com/shko241125/evc/blob/485cb44c0abeacf481c54628124e4d668a57592c/evc/policy.py) | 2. --static은 권한을 좁히기만 한다. --report-v1은 도구 판정과 관측값, 계약 변경, 관측 부재를 따로 기록한다. | enforce 또는 미지 모드를 --static으로 완화할 수 없다. 미실행 입력은 null이다. |
| 변경 전 계약과 저장 전 편집의 차이 | 3. 양쪽에 같은 보고서 변환을 적용한다. 전용 브랜치에서는 실행 ID, 고정 입력과 전체 판정, 과거 요약을 제공한다. | 고정한 실패가 복구돼도 다른 실패가 있으면 전체 실패다. 오래된 실행은 현재 위치로 이동할 수 없다. |
| [pytest 관측기](https://github.com/shko241125/evc/blob/485cb44c0abeacf481c54628124e4d668a57592c/evc/plugin/evc_trace.py), [자원 시험](https://github.com/shko241125/evc/blob/485cb44c0abeacf481c54628124e4d668a57592c/tests/test_resources.py) | 4. 후속 Python provider에서 프로세스 내부의 테스트 전후 FD·작업자·자식 수를 비교하고 잔류분만 재측정한다. | 현재 입력별 프로세스가 종료되면 OS가 자원을 회수한다. 종료 후 0을 누수 없음으로 해석할 수 없다. 풀 초기화, 종료 지연, 측정 누락 대조군을 먼저 만든다. |
| [변경 기록](https://github.com/shko241125/evc/blob/485cb44c0abeacf481c54628124e4d668a57592c/CHANGELOG.md)과 [측정](https://github.com/shko241125/evc/blob/485cb44c0abeacf481c54628124e4d668a57592c/docs/RESULTS.md) | 프로젝트 빌드, 다중 파일 수정, 만료 예외와 사람·agent별 정책은 후속 단계다. 기존 확장은 단일 파일과 승인된 후보에 한정한다. | 컴파일 실패로 미실행된 사례를 회귀로 중복 집계하지 않는다. evc의 자체 실험과 마지막 59/60 중단 기록은 이 제품의 실측에서 제외한다. |

브랜치별 계획과 결과는 각 README와 VALIDATION에 기록한다. 아래는 이전 계획이다.

# Inline Contracts v6 · 변경 전 계약과 비교하는 인라인 검사

대상 v0.3.0 · 기준 v0.2.1 · 2026-12-09

## 비교 검토와 채택 결정

[evc 4362824](https://github.com/shko241125/evc/tree/4362824a92bc0d7fa2745d27611d9f35e63d1dc0)의 구현과 보고서를 읽고 기존 inspect, runCases, extension, CLI 진입점과 대조했다. 아래 evc 수치는 해당 저장소의 자체 보고이며 이번 작업에서 벤치마크를 재실행하지 않았다.

| 검토한 경로 | evc에서 확인한 동작 | Inline Contracts의 선택과 이유 |
|---|---|---|
| evc/engine.py, evc/outcomes.py의 test_leg | 변경된 테스트를 분리하고 기준 시점의 테스트를 동일하게 적용한다. 시간 초과와 테스트 부재도 기록한다. | CLI가 명시적으로 지정한 기준 파일 옆 계약을 양쪽에 적용한다. 현재 계약만 바꿔 통과시키는 문제를 막는다. |
| evc/langs.py, outcomes.py의 compiler_leg | 프로젝트별 컴파일 결과를 비교해 다른 파일의 신규 오류도 찾는다. | 현재 단일 파일 native 진단은 유지한다. 임의 프로젝트 빌드와 의존성 설치에는 별도 동의와 격리 설계가 필요하다. |
| vscode/extension.js의 lensTitle, docs/SPEC.md | 미검증·변경·회귀 상태와 증거를 분리하고 오래된 결과를 표시한다. | 현재 세션의 첫 완주를 기준으로 고정한다. 편집 시 이전 진단을 지우고 새 실패를 우선 표시한다. 세션 종료 시 기준도 폐기한다. |
| docs/RESULTS.md 1절, 5절 | 20개 Python 저장소에서 변경 단위 595/1149가 실행됐다. F8은 테스트 기대값도 함께 수정한 사례다. | 테스트 실행 개수와 미확인 입력을 표시한다. 실행한 사례 수로 줄 커버리지나 Rust 동등성을 주장하지 않는다. |
| CHANGELOG.md, docs/RESULTS.md 5.1절 | 자원 수지 실험과 다국어 수명 검증 계획은 성숙도가 다르다. | 이전 v5의 수명 규칙과 격리 검증은 후속 과제로 유지한다. 이번 변경은 기존 runner가 이미 제공하는 입력별 증거를 사용한다. |

## 구현 순서와 판정 기준

1. 공통 비교 함수를 만든다. 고정 계약의 입력별로 두 관측값이 모두 있을 때만 신규 실패, 기존 실패, 해결, 유지로 분류한다. 누락은 미확인이다. 신규 실패를 기존 실패보다 먼저 안내한다.
2. CLI에 선택형 --baseline FILE을 추가한다. 기준의 소스와 계약을 먼저 읽고 동일 profile과 실행 정책으로 양쪽을 검사한다. 변경된 기대값·누락된 계약은 별도 검토 상태로 반환한다. 주석성 설명과 anchor 변경, 사례 순서는 결과를 바꾸지 않는다. 기준 파일과 계약은 사용자가 신뢰하는 독립 사본이어야 한다.
3. 편집기에서는 추가 프로그램 실행 없이 현재 세션 첫 완주 결과를 비교 기준으로 고정한다. 검증이 덜 끝난 결과, 취소된 버전, AI 후보는 기준이 될 수 없다. sidecar 변경은 기존처럼 세션을 종료한다.
4. 정상, 기존 실패와 신규 실패의 동시 발생, 기대값 동시 수정, 미실행, 문법 오류, 복구, 세션 재시작을 시험한다. 기존 명령과 실행 정책 회귀 시험 후 VSIX를 빌드한다.

## 판단 한계와 다음 검증

비교는 단일 실행에서 관측한 차이다. 비결정적 프로그램은 같은 입력을 반복해도 결과가 달라질 수 있다. evc의 재현 확인과 HEAD 자동 추출, 프로젝트 수준 타입 검사, 실행 줄 추적은 후속 평가 대상이다. 먼저 오탐이 재현되는 예제를 수집하고 재검사 비용과 오탐 감소를 함께 측정한다. 현재 버전에서 기존 실패는 계속 실패로 유지하며 신규 회귀 여부는 별도 필드로 전달한다.


---

# Inline Contracts v5 · 메모리·자원 수명과 검증기 실행 권한

2026-12-09 | 구현 기준 v0.2.1 | 대상은 사람이 편집하거나 에이전트가 생성한 단일 파일이다.

## 이번 개정의 결정

편집기가 코드를 검사할 때도 권한을 사용한다. 따라서 검사 결과에 프로그램의 정적 판정, 실행한 계약 사례, 실행 정책의 결정을 함께 남긴다. 사용자가 정한 정책 때문에 테스트를 생략하면 정적 진단은 유지하고 전체 계약은 미확인으로 표시한다. 이를 첫 릴리스로 구현했다. Rust 수준이라는 장기 목표는 결함 종류, 지원 언어 부분집합, 전제 조건별로만 평가한다.

## 공개 사례에서 도출한 우선순위

| 근거 | 제품에 닿는 조건 | 구현 또는 다음 조치 |
|---|---|---|
| [Rust/Cargo CVE-2026-33056](https://blog.rust-lang.org/2026/03/21/cve-2026-33056/) · 패키지 압축 해제 경로 | Cargo 프로젝트 분석에서 의존성을 가져오면 빌드 전에 노출될 수 있다. 현재 단일 파일 rustc 경로와 구분한다. | Cargo adapter 도입 전 toolchain과 registry 출처, 잠금 파일, 오프라인 해석 가능 여부를 기록한다. |
| [Rust Windows CVE-2024-24576](https://blog.rust-lang.org/2024/04/09/cve-2024-24576/) · 배치 파일 인자 처리 | 플랫폼과 실행 대상 종류에 따라 인자 전달의 보장이 달라진다. 현재 지원 범위는 Linux다. | Windows 지원의 선행 조건으로 실제 OS별 runner 검증을 둔다. |
| [RustSec RUSTSEC-2020-0071](https://rustsec.org/advisories/RUSTSEC-2020-0071.html) · time 라이브러리의 환경 접근과 스레드 | 의존성과 네이티브 호출의 전제가 깨지면 호출자 코드만 봐서는 위험을 판정하기 어렵다. | 버전 일치, 대상 플랫폼, 호출 도달성, 증거 부족을 별개 필드로 둔다. |
| [Rust Reference · procedural macros](https://doc.rust-lang.org/reference/procedural-macros.html) | 빌드 단계에서 확장 코드가 컴파일러와 같은 자원에 접근한다. | 현재 restrict는 제한된 호출 정책이다. 프로젝트 빌드·매크로를 지원할 때는 검증된 OS 격리를 먼저 제공한다. |
| [2026 Verizon DBIR](https://www.verizon.com/business/resources/T26a/reports/2026-dbir-data-breach-investigations-report.pdf), [CISA KEV](https://www.cisa.gov/known-exploited-vulnerabilities-catalog) | DBIR 표본에서 취약점 악용이 초기 접근의 31%였다. 이 비율을 특정 언어나 이 확장의 사고 확률로 쓸 수 없다. KEV는 실제 악용 근거의 한 신호다. | 향후 읽기 전용 advisory snapshot에 출처·수집 시각·alias·영향 버전을 기록한다. KEV와 실제 도달성이 모두 확인된 항목을 먼저 검토한다. 오래된 snapshot과 누락된 버전은 unknown이다. |

## 언어별로 보장을 옮기는 방법

| 설계 기준 | MVP 이후 첫 규칙 | 검증 범위와 반례 |
|---|---|---|
| Rust move/borrow, Drop | rustc가 제공한 진단과 책임 범위를 보존한다. 별도 규칙으로 열린 파일 수와 작업 종료 후 남은 handle을 본다. | 안전한 Rust에도 순환 참조나 의도적 누수가 가능하다. Drop이 호출되는 정상 종료와 강제 종료를 구분한다. |
| [Swift 6.2 safe interoperability](https://www.swift.org/blog/swift-6.2-released/) | C++ 경계를 넘는 참조는 owner와 반환값의 수명 관계를 명시한 경우부터 검사한다. | annotation이 없는 FFI는 판정 유보다. |
| [Go 1.26](https://go.dev/doc/go1.26), Java, Python | GC의 heap 회수와 파일·소켓·작업의 종료 책임을 따로 표현한다. Close, try-with-resources, with의 언어별 의미를 adapter에 둔다. | heap이 회수되어도 연결 풀이 소진될 수 있다. 풀에 반환하는 것과 물리 연결을 닫는 것을 구분한다. |
| C/C++ 동적 버퍼 | 할당·소유권 이전·재할당·borrow 무효화·해제 사건을 추적한다. | 확장 실패 시 원래 소유권 보존, 성공 시 기존 참조 무효화, custom allocator 미확인을 구별한다. |

## 자원 모델과 반례 검토

컨텍스트마다 활성 자원과 정리 책임자를 기록한다. 자원은 성공적으로 획득한 시점에만 등록한다. 컨텍스트 종료 시 자식 작업을 취소하고 완료를 기다린 뒤 의존 관계의 역순으로 정리한다. 소유권을 이전하면 원래 컨텍스트의 정리 의무와 새 컨텍스트의 등록을 함께 갱신한다. 정리 실패 시 재시도 가능 여부는 해당 API 계약에서 가져온다. 동적 증가는 허용하며 요청량 예약, 할당 성공 시 확정, 실패 시 예약 반환을 분리한다. 외부 프로세스·FFI·추적 불가능한 alias가 개입하면 unknown으로 내린다. 이는 후속 provider의 명세다.

| 검토 라운드 | 최초 가설 → 반례 | 채택한 판정과 시험 |
|---|---|---|
| 1 · TRIZ 시간 분리 | 편집할 때 항상 전체 검증 → 단일 키 입력도 로컬 코드를 반복 실행 | 정적 진단과 동적 계약을 분리한다. restrict에서 정적 성공이어도 사례 0개면 계약 미확인. 구현·시험 완료 |
| 2 · TRIZ 공간 분리 | 임시 디렉터리면 격리 → OS 사용자 권한은 그대로 유지 | 격리 provider 없는 enforce는 도구 호출 전에 중단. 구현·시험 완료 |
| 3 · Ansatz 수명 | 소유자 스코프가 끝나면 닫기 → 반환한 스트림 또는 살아 있는 비동기 자식이 계속 사용 | transfer와 join을 모델링한다. 다음 단계에서 정상 이전, 취소 중 완료, 이중 정리 fixture를 대조한다. |
| 4 · Ansatz 용량 | 자원 개수가 일정하면 안전 → 버퍼 하나도 계속 커질 수 있음 | 개수와 byte budget을 함께 기록한다. 한도 전후, 동시 예약, 할당 실패 후 복구를 검사한다. |
| 5 · 증거의 강도 | 테스트 통과로 수명 안전 확정 → 미실행 예외 경로의 누수 | observed, statically verified under assumptions, unknown을 구별한다. 반례는 최소 입력과 코드 위치로 반환한다. |

## 구현 상태와 사용 계약

VS Code 사용자 설정 inlineContracts.executionMode와 CLI 환경 변수 INLINE_CONTRACTS_MODE가 같은 판정 함수를 사용한다. VS Code는 세션 시작 시 실행 경계를 알린다. CLI는 비대화식이며 결과 JSON의 policy와 종료 상태를 소비한다. 기존 동작과의 호환을 위해 기본값은 advise다.

| 모드 | 허용하는 작업 | 호출자가 받는 의미 |
|---|---|---|
| observe | 기존 내장 도구 및 등록 계약·사용자 profile | 로컬 실행 판단과 실제 결과 기록 |
| advise | observe와 동일한 실행 범위 | advisory 표식과 로컬 권한 경계 고지 |
| restrict | 내장 native 단일 파일 검사 | legacy와 사용자 정의 profile 보류. 계약이 있으면 컴파일 오류는 유지하고 성공한 정적 검사 후에도 unknown |
| enforce | 격리 provider가 준비될 때까지 subprocess 시작 보류 | unknown, held. 강한 모드를 요청한 호출자가 하위 모드로 자동 전환되지 않는다. |

CLI 결과에서 checked는 정적 검사 완료, pass는 등록한 사례 통과다. 종료 코드 0 안에서도 두 값을 구분해야 한다. 1은 거부·실패, 2는 미확인이다. AI 수정 후보도 같은 정책을 통과해야 한다. 이 정책은 이 확장이 시작하는 작업에 적용된다. 다른 확장·터미널·외부 agent의 실행 권한은 별도다.

## 단계별 출하 기준

1. **현재 v0.2.1**. 공통 실행 정책과 회귀 시험. Linux에서 33개 중 31개 통과, rustc·tsc 의존 시험 2개 생략. JS restrict 계약 파일 30회 순차 실행에서 전체 검사 p50 39 ms, p95 97 ms. 단일 프로세스·단일 예제이며 에디터 debounce 제외. VS Code 실제 UI, Rust 동등성, 메모리 수명 증명은 미검증이다.
2. **다음 최소 구현**. Python 단일 함수에서 내장 open과 with만 추적한다. 정상·return·예외 간선, 소유권 이전 미확인을 포함한다. 정상/오류 쌍을 각 분기마다 만들고 미지원 alias는 unknown으로 보고한다. 첫 버전은 advise로 제공한다. 사람에게는 획득 위치와 정리되지 않은 종료 경로, agent에는 같은 rule ID와 두 위치를 반환한다.
3. **격리와 동적 검증**. Linux provider에서 입력은 읽기 전용, 임시 출력만 쓰기 허용, 네트워크 차단, CPU·메모리·프로세스 수 상한, 취소 후 자식 회수를 실제 실행으로 확인한다. 필수 조건 하나라도 확인 실패 시 enforce는 계속 held다. 그다음 선택된 unit test와 자원 카운터를 실행한다.
4. **다국어 확대**. 동일 사건 명세에 두 번째 언어를 연결하되 언어별 예외·별칭·취소 의미를 fixture로 증명한다. Rust 안정판 버전을 고정하고 move/borrow 오류·정상 쌍으로 직접 rustc와 비교한다. C/C++에는 언어 기본 진단과 선택형 sanitizer 관측을 따로 기록한다. 개별 adapter의 지원 표를 공개한다.
5. **성능 승격 조건**. 같은 장비·옵션·입력으로 직접 도구와 확장을 교차 실행하고 cold/warm 각각 30회 이상 측정한다. 정적 판정 일치, 위치 정확도, 추가 결함 발견, 정상 코드 오차단, unknown 비율, p50/p95 지연, peak RSS를 따로 낸다. 초기 제안 기준은 명시된 정상·오류 corpus에서 판정 불일치 및 정상 오차단 0건, warm p95 추가 지연 100 ms 이하다. 통과한 언어·규칙만 restrict 승격 후보로 둔다. 실제 버그 수정 시간은 사람과 agent를 나누어 동일 과제에서 compiler 단독 대비 측정한다. 생성물 실행 성능에는 별도 벤치마크가 필요하다.


---

## 이전 계획 v4 · Rust 수준의 개발 피드백을 목표로 한 구현 계획
2026-12-09 · v0.2 구현 및 평가 기준

## 목표를 시험 가능한 단위로 나누기

| 질문 | 비교군과 관측 단위 | 판정 조건 |
|---|---|---|
| 오류를 언제 찾는가 | 같은 언어·옵션·단일 파일·장비에서 원래 도구와 확장의 종료 결과, 첫 진단까지의 시간 | 버전·표본 수와 cold/warm 조건을 기록한다. 확장 지연과 400 ms debounce는 분리한다. 언어 간 절대 시간으로 우열을 정하지 않는다. |
| 오류를 이해할 수 있는가 | rustc의 code, primary span, secondary span, help와 각 언어 도구가 실제 제공한 정보 | 출처가 있는 줄, 원문, 코드, 다른 관련 줄을 제공한다. 원본 도구에서 없는 정보는 추정하지 않는다. 최종 유용성은 블라인드 수정 과제로 측정한다. |
| 언어가 무엇을 보장하는가 | Rust의 move·borrow 반례와 각 언어에서 대응 가능한 정적 검사 | 소유권 보장은 언어·모드·도구에 귀속한다. 계약 5개 통과는 그 5개 입력의 동작 증거다. |
| 추가로 어느 결함을 찾는가 | 같은 프로그램에서 compiler만 실행한 결과와 독립 계약까지 실행한 결과 | 유효한 잘못된 경계식을 컴파일러가 수락해도 확장이 반례를 제시해야 한다. 정상 구현과 잘못된 변경을 쌍으로 비교한다. |
| 생성 프로그램도 빨라지는가 | 같은 알고리즘·입력·최적화 조건에서 실행 시간, 메모리, 바이너리 크기 | 별도 벤치마크 대상. 이번 릴리스는 진단 및 검증기다. 최적화 backend와 산출물 성능 우위는 입증 범위 밖이다. |

## v0.1 재검토와 단계별 구현

1. **진입 비용 제거**. 기존 시작 명령·신뢰 절차를 유지하되 sidecar가 없으면 파일 확장자와 내장 native profile을 사용한다. 잘못된 sidecar는 오류로 처리한다. 무계약 세션에서는 소스의 main과 테스트를 실행하지 않는다.
2. **정보 손실 제거**. 하나의 취소 가능한 subprocess 실행기가 종료 상태·stdout·stderr를 보존한다. 컴파일러가 로컬 소스 위치를 지목한 진단과 toolchain/환경 문제를 구분한다. 도구가 신뢰할 위치를 주지 않으면 파일 안에 허위 밑줄을 표시하지 않는다.
3. **컴파일 한 번, 사례별 독립 실행**. 단일 버퍼에서 C/C++/Rust/Java를 컴파일하고 같은 artifact로 여러 사례를 검증한다. Python/JS는 실행 전 구문 검사를 한다. TypeScript는 설치된 tsc로 strict 단독 파일 검사를 수행한다. AWK·사용자 profile은 기존 실행 모델 유지. 빌드 오류가 있으면 계약 실행을 건너뛴다.
4. **편집 흐름**. 문서 버전·세션·취소 신호를 재검증한 뒤 결과 게시. native 오류와 동작 반례를 구분하고 기존 모델 수정 경로에서는 등록된 사례를 통과한 후보만 적용한다. 여러 파일의 빌드·언어 서버를 대체하려는 전역 재분석은 피한다.
5. **반례에 기반한 출시**. 정상 / native-rejected / compiler-accepted-but-wrong / unavailable를 시험한다. Rust 전용 move 오류와 TypeScript 타입 오류는 실제 executable이 있을 때 돌리고 실행 여부를 기록한다. 언어별 직접 도구와 wrapper 지연·진단 일치 여부를 수집한다.

## 확대 결정

다음 마일스톤은 단일 파일에서 Cargo crate, tsconfig, compile_commands.json, JVM 모듈 등 실제 프로젝트 설정을 보존하는 것이다. 우선순위는 단일 파일 결과가 실제 빌드와 달라진 사용자 사례로 정한다. Python 타입 검사, Go 모듈, C# 프로젝트, C/C++ 수명·자원 분석은 별도 provider로 실측한다. 영속 compiler worker나 증분 캐시는 기준선 대비 효과와 캐시 무효화 시험 이후 도입한다.

정식으로 ‘Rust 수준’이라 부르려면 유형별 정상·결함·의도 변경 데이터, 동등한 도구 설정, 프로젝트 단위 holdout, Rust 대조군을 확보한다. 제안 문턱은 지원한다고 선언한 오류에서 native 진단 손실 0, 허위 차단의 단측 95% 상한 1% 이하, 대표 편집에서 첫 결과 p95 1초 이내, 대조 사용자 과제에서 수정 시간 및 오류율 악화 없음이다. 현재 소형 fixture의 통과는 호환성 회귀 시험이다. 근거는 rustc JSON 규격(https://doc.rust-lang.org/rustc/json.html), Rust borrowing 규칙(https://doc.rust-lang.org/book/ch04-02-references-and-borrowing.html), GCC 진단 형식(https://gcc.gnu.org/onlinedocs/gcc/Diagnostic-Message-Formatting-Options.html), TypeScript noEmit(https://www.typescriptlang.org/tsconfig/noEmit.html)이다.

## 이번 리비전의 구현 결정

| 가설 | 반례 | 채택한 구현과 통과 조건 |
|---|---|---|
| 실행 종료 코드 하나면 충분하다 | 올바른 C가 프로젝트 전용 헤더를 필요로 하면 복제한 파일에서 컴파일이 실패한다. | tool의 종료값을 보존한다. 알려진 의존성 누락은 inconclusive로 분류한다. 모든 빌드 환경 차이를 자동 식별할 수 없어 단일 파일 profile을 결과 범위로 명시한다. |
| 빠른 피드백에는 suite 전체가 끝나야 한다 | C/C++ compiler 경고는 계약 5개 실행 전 이미 도착한다. | 동일 버전이면 native 결과를 먼저 게시한다. 후속 사례가 모두 끝나면 두 종류의 증거를 함께 표시한다. |
| compiler의 수정 권고를 바로 적용해도 된다 | Rust의 여러 부분이 연결된 제안, 다른 파일 제안, C 문자열의 byte 위치와 편집기 위치가 다를 수 있다. | GCC 단일 식별자 fix-it과 Rust 단일 로컬 MachineApplicable 편집만 후보로 채택한다. diff 확인, 재검증, 버전 확인, 승인 적용 순서를 강제한다. |
| 모든 언어가 Rust와 같은 속성에서 경쟁한다 | 동적 이름 조회가 있는 Python/JS 프로그램은 구문 검사에서 수락될 수 있다. | 수락된 미검증 사례를 별도 대조군으로 보존한다. 향후 타입·수명 분석은 언어별 전제와 오탐을 함께 측정한다. |

## 다음 리비전의 인수 시험

| 단계 | 구현 범위 | 종료 조건 |
|---|---|---|
| R1 · 이번 릴리스 | 단일 파일 검사, compiled artifact 재사용, 구조화된 진단, 제한된 native Quick Fix, 실행 계약, 직접 도구와 대조 | 실제 사용 가능한 도구별 정상·오류·경계 동작 실험. 미설치 및 parser 모의 시험을 실측과 분리 |
| R2 · Rust 기준 및 프로젝트 문맥 | 같은 머신에서 rustc/tsc 필수 행 실행. Cargo workspace, tsconfig, JVM 및 C/C++ 빌드 설정을 한 생태계씩 연결 | 실제 프로젝트 진단을 도구 직접 호출과 비교. 미저장 파일 overlay로 원본 빌드를 오염시키지 않고, 외부 정의나 생성 코드의 위치를 원본에 매핑 |
| R3 · 정적 의미 확대 | Python 타입 분석, JS/TS null 관련 검사, C/C++ 초기화·자원 관련 분석, Go·C# 타입 검사. 기존 언어 서버의 진단과 중복 제거 | 결함 유형별 recall, 오차단, 관련 위치, 유효한 수정률을 분리 공개. 동일 원인의 경고 개수를 검출 개수로 세지 않음 |
| R4 · 편집 생산성 및 성능 | 새 process 생성과 tool 초기화가 지배적인 언어부터 지속 worker/증분 빌드 도입. 대조군은 기존 IDE와 native 연속 검사 | 프로젝트/파일 크기와 cold/warm별 p50/p95, 메모리, stale 결과 0건. 같은 난도의 변경을 교차 배정해 올바른 수정까지 시간과 holdout 오류율 비교 |
| 별도 backend 실험 | 동일 기능의 Rust 및 타 언어 프로그램을 release 설정으로 빌드해 clean build/단일 수정 rebuild/실행 throughput/peak RSS 분리 측정 | 결과 동등성·입력 분포·compiler flags·hardware를 고정하고 분산 공개. 프런트엔드의 진단 개선과 분리해 투자 여부 결정 |

## 📚 학습 노트

**Primary span** — 컴파일러가 오류의 주된 원인으로 지정한 소스 범위다. Rust가 제공한 byte 위치는 이모지·한글 앞뒤에서 VS Code의 UTF-16 인덱스와 달라질 수 있어 변환 시험을 둔다.

**계약 반례** — 언어 규칙상 유효한 프로그램이라도 요구에 맞지 않는 결과를 보이는 입력이다. 입력 10을 찾아내는 것과 모든 정수에서 정확함을 증명하는 것은 보장 범위가 다르다.

더 깊이 볼 것 — rustc JSON의 DiagnosticSpan, suggestion_applicability, Cargo의 compiler-message와 GCC의 parseable fix-it을 비교한다.
