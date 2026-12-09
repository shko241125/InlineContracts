# Inline Contracts · 메모리와 자원 수명 관리 구현 계획
2026-12-09 · v0.2 후속 설계 · 사람과 AI 코딩 에이전트 공용

## 1. 제품 목표와 보장 경계

편집 버전이 바뀌면 이전 버전의 검사 작업은 끝나야 하지만, 같은 편집 세션에서 사용하는 컴파일러 캐시는 살아 있어야 한다. 반대로 DB 연결을 빌린 요청이 끝났다고 연결 풀까지 닫으면 정상 작업이 실패한다. 따라서 “컨텍스트가 바뀌면 모두 해제”를 구현하면 안 된다. **무엇이 끝났는지 정의하고, 그 범위가 소유한 자원과 빌린 자원을 구분하는 것**이 출발점이다.

| 속성 | Rust 비교 기준 | 제품에서 주장할 수 있는 조건 |
|---|---|---|
| 메모리 안전 | sound한 safe Rust에서 소유권과 대여 규칙이 무효 참조 등 안전성 위반을 제한한다. unsafe/FFI 경계에는 별도 의무가 있다. | 대상 컴파일러의 증명 또는 우회할 수 없는 제한된 타입·API 범위에서만 정적 보장을 표시한다. 런타임 테스트로 임의의 C/C++ 포인터 안전성을 인증하지 않는다. |
| 자원 회수 | Rust도 mem::forget이 가능하고 destructor가 항상 호출된다는 보장은 없다. | 관리 대상 핸들에 대해 회수 성공 또는 잔류 자원과 복구 책임자를 기록한다. 정상 종료, 취소, 강제 종료를 다른 조건으로 평가한다. |
| 동적 확장 | Vec은 용량 확장을 허용하며 재할당이 발생할 수 있다. | 예약한 범위 안에서 확장하고, 실패하면 이전 데이터·소유권·사용량을 보존한다. 메모리 사용량 제한과 참조 유효성은 다른 검사다. |
| 운영상 추가 가치 | 언어의 소유권만으로 요청별 메모리 예산·외부 세션 만료 정책이 정해지지는 않는다. | 동일 Rust 프로그램에도 요청별 한도와 종료 감사를 적용할 수 있다. 이 축에서 측정한 개선과 언어 전체의 안전성을 구분한다. |

## 2. 어떤 방법을 어디에 적용할 것인가

| 방법 | 적합한 대상 | 채택할 규칙 및 실패 경계 |
|---|---|---|
| 소유권·대여·이동 | 파일, socket, 고유 native handle | 최종 close 책임자는 하나. borrower는 close하지 않고 유효 세대에서만 사용한다. owner 이동은 원자적으로 수행한다. raw handle이 외부로 나가면 검사 범위를 unknown으로 낮춘다. |
| RAII·구조적 정리 | Rust Drop, C++ RAII, Java try-with-resources, Python with/ExitStack | 획득 직후 정리 동작을 등록한다. 부분 획득 실패에서도 등록된 자원을 역순 정리한다. 비동기 close는 완료를 await한다. |
| 영역 단위 할당 | 구문 트리, 요청별 임시 배열처럼 수명이 같은 객체 | scope별 arena를 묶어 해제한다. 결과가 외부로 나갈 때는 복사하거나 상위 owner로 명시적으로 이동한다. arena 해제와 외부 파일·소켓 close를 각각 수행한다. |
| 구조적 동시성 | 자식 task, timer, subprocess | 부모 종료 시 새 자식을 막고 취소 → join → 의존 자원 close 순서를 지킨다. 취소 신호 수신과 종료 확인은 다른 이벤트다. |
| GC + 명시적 close | Java/JS/Python의 관리 heap과 외부 자원 | GC 대상의 생존 참조와 OS 자원의 소유권을 분리한다. GC/finalizer에 시간 제한이 있는 반환 책임을 두지 않는다. |
| 공유 자원·풀 | 불변 캐시, DB connection pool | scope가 반납하는 것은 lease다. 풀의 owner만 실물을 닫는다. 공유 캐시에 상한·퇴거 기준을 두고 참조 순환·장기 구독은 별도 탐지한다. |
| 용량 제한·프로세스 격리 | 제어할 수 없는 native allocator, 컴파일러 자식 프로세스 | 관리 allocator의 바이트 장부와 OS 메모리 계수를 구분한다. Linux에서 위임된 cgroup v2가 있으면 worker를 감싸고 memory.events도 수집한다. worker 강제 종료는 외부 DB 상태의 rollback을 보장하지 않는다. |
| 만료·재조정 | 프로세스보다 오래 사는 외부 job·세션 | 서버 측 lease/TTL, 작업 ID, 멱등 해제, 재시작 시 조회로 잔류 작업을 추적한다. 서버가 이 기능을 제공하지 않으면 ‘강제 회수 보장’ 능력을 광고하지 않는다. |

## 3. 실행 프로토콜

scope 계층 예시는 workspace → editor session → document revision → verification → case다. 문서 포커스 이동은 종료로 취급하지 않는다. 새 버전, 파일 닫기, 사용자 취소, 작업 완료, deadline, workspace 종료를 별도의 종료 이유로 기록한다. AI agent의 도구 호출 취소와 인간의 중지 버튼은 같은 프로토콜을 호출한다.

1. open 상태에서만 acquire를 허용한다. 생성 중에는 pending 횟수를 먼저 올린다. 종료와 경합해 실제 획득이 늦게 완료되면 호출자에게 넘기지 않고 즉시 회수한다. 획득 실패 시 pending 예약을 반환한다.
2. handle에는 owner, generation, 단위, release 동작을 둔다. transfer는 양쪽 scope가 open이고 대상 예산이 충분할 때만 단일 트랜잭션으로 소유권과 장부를 바꾼다. 공유 조상에는 이중 청구하지 않는다. 옛 핸들은 무효화한다.
3. close는 open → closing으로 한 번만 전이한다. 동시에 여러 주체가 close를 호출하면 같은 완료 결과를 기다린다. 자식 task를 중단하고 종료를 확인한 뒤 의존성 역순으로 해제한다. 하나의 해제가 실패해도 독립 자원의 정리는 계속한다.
4. pending=0, 미종료 자식=0, 미반환 관리 자원=0을 관측하면 closed. 확인 실패나 시간 초과는 residual로 기록한다. 재시도 가능한 해제만 재시도한다. 파일 번호 재사용처럼 두 번째 close가 다른 객체를 해칠 수 있는 경우에는 실패 후 무조건 재호출하지 않는다.
5. 갑작스러운 프로세스 사망은 별도 경로다. verifier 외부의 supervisor가 worker 종료를 기다리고 자신이 소유한 임시 디렉터리를 정리한다. 영속 자원은 ID와 lease를 사용해 별도 복구한다.

## 4. 동적 메모리를 계속 허용하는 예산 설계

바이트, FD 개수, 프로세스 개수는 단위별로 별도 제한한다. 각 scope와 조상에 대해 committed + reserved + 신규 예약 ≤ hard_limit을 만족할 때만 예약한다. 검사와 예약은 원자적이어야 한다. soft_limit은 관측·퇴거·backpressure의 시작점이다. 사용 중인 자원을 임의로 해제하는 신호로 쓰지 않는다.

예를 들어 살아 있는 64 MiB 버퍼를 96 MiB로 늘릴 때, 새 버퍼를 만들고 복사하는 경로는 순간적으로 **160 MiB**가 필요하다. 상한이 128 MiB라면 +32 MiB만 예약하는 구현은 잘못된 허용을 낸다. 새 96 MiB를 먼저 예약하고, 성공한 뒤 이전 64 MiB를 반환한다. 실패 시 기존 버퍼 그대로 재시도 가능한 오류를 반환한다. 분할 버퍼가 허용되는 알고리즘이면 32 MiB chunk를 추가하는 대안이 있다. 연속 주소를 요구하는 API에는 이 대안을 적용할 수 없다. 실제 allocator overhead와 OS accounting 차이는 보수적 여유분 및 외부 관측으로 기록한다.

재할당 중 기존 view가 살아 있으면 이동을 금지하거나, 안정된 간접 handle을 거쳐 세대 확인 후 재접근하게 한다. 이미 내보낸 raw pointer를 세대 카운터로 보호할 수 없다. 메모리 비용이 장부에서 감소해도 allocator가 풀에 보관하면 RSS가 즉시 내려가지 않을 수 있다. 장부, heap, RSS를 각각 보고한다.

## 5. 정책 강도와 사용하는 주체

| 모드 | 확장/CLI 동작 | 집행 권한과 미확인 처리 |
|---|---|---|
| observe · 관찰 | 구조화 이벤트와 종료 요약만 기록 | 성능 기준선과 규칙 도입 전 자료 수집. 미계측 영역 표시 |
| advise · 조언 | 편집기에는 위치·이유·수정 예시, agent에는 동일 rule_id와 가능한 조치 반환 | 계속 진행 가능. 기본 제안 모드. 추정과 관측을 구분 |
| restrict · 제한 | 해당 규칙의 확인된 위반에 한해 관리 runner의 새 할당·작업 시작 또는 선택한 CI 단계 중지 | 실행 중인 무관 작업은 유지. 증거 부족은 UNKNOWN. 예외는 권한·이유·범위·만료를 검사 |
| enforce · 강제 | 필수 규칙의 승인된 provider와 집행 경계를 실행 전 확인. 경계 안의 위반 연산은 선제 차단 | provider 부재·우회 경로·필수 검사 불명은 INCOMPLETE로 시작/승격 보류. 실제 회수 실패는 residual로 보고 |

규칙별 선택을 허용한다. 예를 들어 메모리 hard limit은 enforce, 캐시 보유 기간은 advise, 스트림 누수는 관찰부터 시작한다. 강도를 높인다고 휴리스틱이 증명으로 변하지 않는다. **검출 시점(정적/실행 전/실행 후), 증거(증명/계측/추정), 적용 범위**를 강도와 독립된 필드로 둔다. 사후 로그만 제공하는 provider에는 할당 선제 차단 권한을 선언할 수 없다.

사람과 agent에 같은 입력이면 같은 판정을 준다. 권한은 주체의 종류보다 인증된 역할에 귀속한다. 프로젝트 소유자가 최소 강도를 설정하고 개별 사용자는 그 이상을 선택할 수 있다. 로컬 실험의 선호 설정이 조직 CI 정책을 약화시키지 않는다. 실행 중에는 시작 시 확정된 정책 버전을 사용한다. AI가 생성한 패치가 정책 자체나 독립 oracle을 바꾸면 별도 권한으로 검토한다.

예시 rule R-BUDGET-01에서 agent 응답은 다음과 같다. 인간에게도 같은 수치와 복구 선택지를 보여준다.

```json
{"rule_id":"R-BUDGET-01","mode":"enforce","scope":"revision/42","decision":"DENY","evidence":"atomic_reservation","unit":"MiB","held":64,"requested":96,"limit":128,"existing_buffer_valid":true,"actions":["use_chunked_growth_if_supported","request_budget_change"]}
```

DENY는 확인된 연산 거부, INCOMPLETE는 필수 집행 능력 부재다. agent는 같은 scope·정책·입력으로 반복 실패하면 자동 재시도를 중단한다. 인간은 원인 위치, 소유자, 해제 예정 경계와 정리 결과를 열람할 수 있다. agent도 같은 evidence ID를 재조회한다.

## 6. 언어별 초기 적용 순서

- Rust/C++에서는 이동 가능한 소유 handle과 RAII wrapper를 우선한다. unsafe/raw pointer, custom deleter 및 FFI 경계에는 반환 책임과 호출 thread를 명시한다. Rust의 borrow 오류를 다른 언어에도 자동으로 증명할 수 있다고 표시하지 않는다.
- Java에서는 AutoCloseable·try-with-resources, native 메모리에는 환경이 지원하는 Arena를 후보로 둔다. Python은 with/async with 및 ExitStack, JS는 명시적인 finally/dispose와 AbortSignal을 우선한다. Node의 AbortSignal 발행은 실제 자식 종료 확인을 대신할 수 없다.
- C에는 소유 handle API와 단일 cleanup 경로, 실패 주입을 먼저 제공한다. 임의 malloc 호출까지 포함하는 강제 모드는 통제된 allocator 또는 OS 격리·제한처럼 실제로 적용한 경계별로 따로 선언한다.

## 7. 기존 구현에서 시작하는 마일스톤

| 단계 | 변경 대상과 산출물 | 합격 조건 |
|---|---|---|
| M1 · 검사기 자체 | src/session.ts의 Revision·WorkQueue에 scope ID, src/process.ts에 자식 종료 증거, src/inspect.ts 임시 폴더에 acquire/release 기록. 원래 검사 실패와 정리 실패를 둘 다 보존 | 연속 편집 100회·취소·정상 종료 시 살아 있는 관리 child 및 잔류 임시 폴더 0. 닫힌 revision으로 진단 게시 0 |
| M2 · 정책 | 규칙 schema, capability manifest, 동일 판정기, VS Code 표시·CLI JSON, 프로젝트 하한 및 한시 예외 | 같은 이벤트를 인간/agent 경로에서 재생해 결과 동일. 권한 없는 강도 하향 거부. enforce에서 관측 전용 backend는 INCOMPLETE |
| M3 · 관리 allocator와 worker | 바이트 예약, 소유권 이전, 부모 예산, supervisor. 지원 Linux에서만 cgroup 검증 | 동시 두 예약이 마지막 예산을 다투면 최대 하나 성공. 확대 실패 후 데이터·장부 보존. 실제 OS 한도와 장부 한도 분리 표시 |
| M4 · 대상 프로그램 | C/C++·Rust 소유 handle 실험군, Java·Python·JS 자원 scope adapter. 계측한 실행 경로 및 외부 경계 보고 | target에서 일부러 빠뜨린 파일 반환은 target 증거로 검출. 검사기 자체가 정상 종료했다는 사실만으로 target 성공 처리하지 않음 |
| M5 · 비교 평가 | native Rust, native target, target+조언, target+집행, Rust+동일 집행을 같은 workload로 비교 | 정상 프로그램 오차단, 결함별 예방/사후검출/미검출, 회수 p95, peak memory, 처리량·편집 지연, 미집행 비율 공개 |

## 8. 설계를 깨뜨리는 인수 사례

| 교란 | 관찰할 결과 |
|---|---|
| 예산 100 중 60 사용, 두 주체가 동시에 30씩 예약 | 하나만 성공. 실패한 요청이 부분 할당을 노출하지 않는다. |
| 획득 중 취소, 생성 직후 예외, 이중 종료 | pending 정산, 단일 release, 모든 종료 호출자가 같은 결과 수신 |
| 하위 scope 종료 중 상위 scope로 결과 이전 | 선형화 시점에 따라 이전 또는 거부 중 하나. 두 owner에 남거나 사라지는 자원 0 |
| DB 풀 lease와 공유 캐시가 남은 상태에서 요청 종료 | 요청 lease만 반납. 다른 요청의 자원과 workspace 캐시는 유효 |
| 비동기 작업이 취소를 무시함 | join 제한 후 residual, 관리 프로세스라면 정책에 따른 종료. 살아 있는 borrower가 접근하는 메모리를 조기에 해제하지 않음 |
| raw pointer 또는 외부 라이브러리의 미계측 할당 | 계측 범위 누락을 명시. enforce 요청에서 해당 속성을 보장할 수 없으면 거부 |
| worker 강제 종료, 외부 작업 종료 응답 유실 | OS 자원과 외부 자원 결과 각각 보고. 원격 확인 전 회수 성공 선언 금지 |
| 정상 캐시 warm-up 후 RSS 유지, 반복 작업마다 FD 증가 | RSS 하나로 누수 단정 금지. 반환 의무가 있는 FD 증가를 scope별로 추적 |

Rust 비교 시 정적 거부 사례와 실행 후 누수 검출을 같은 점수로 합산하지 않는다. 런타임 도달 전 차단한 이벤트만 예방으로 집계한다. 강제 모드가 모든 요청을 거부하는 방식으로 좋은 점수를 받지 않도록 정상 작업 완료율과 INCOMPLETE 비율도 반드시 제시한다. 이번 산출물은 계획이며 위 목표치는 새 구현의 실측값이 아니다.

## 자료와 학습 노트

- Rust Reference · Destructors https://doc.rust-lang.org/reference/destructors.html
- Rust std · forget, Vec https://doc.rust-lang.org/std/mem/fn.forget.html · https://doc.rust-lang.org/std/vec/struct.Vec.html
- Python · contextlib, TaskGroup https://docs.python.org/3/library/contextlib.html · https://docs.python.org/3/library/asyncio-task.html
- OpenJDK · Foreign Function & Memory API https://openjdk.org/jeps/454
- Linux kernel · cgroup v2 https://docs.kernel.org/admin-guide/cgroup-v2.html

**Lease** — 도서관 책을 빌린 사람이 책을 폐기하지 않고 반납하듯, 요청은 풀에서 빌린 사용권을 반환한다. 실제 시스템에서는 반납 요청이 유실될 수 있으므로 만료 및 잔류 확인도 설계한다.

**Peak reservation** — 이사 중 두 집의 짐이 잠시 겹치듯, 재할당 순간에는 이전 버퍼와 새 버퍼가 동시에 살아 있을 수 있다. 더 깊이 볼 주제는 allocator의 in-place 확장 조건과 cgroup의 실제 메모리 계수 차이다.
