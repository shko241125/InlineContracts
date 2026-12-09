# v0.4.0 구현 상태 · 2026-12-09

[evc 재검토와 공통 계획](PLAN.md) 1~3단계를 이 브랜치에 반영했다. 아래 최초 설계와 다른 점을 먼저 기록한다.

- 실제 구현은 src/report.ts, src/terminal.ts, src/extension.ts에 있다. 첫 편집기 완주가 세션 기준이고 CLI의 --against-head는 별도 디스크 기준이다. Git 작업의 결과를 미저장 버퍼에 덮어쓰지 않는다.
- 로컬 단일 발행자이므로 별도 통신 계층을 생략했다. Revision의 취소 신호와 문서 버전, 터미널 active 실행 UUID를 사용한다. 같은 실행에서 종료 뒤 도착한 진행 알림을 버린다. 새 실행은 이전 결과의 입력을 즉시 차단한다.
- 터미널은 고정된 사례 ID와 boolean 판정을 표시한다. 입력 원문은 기존 IDE 진단에서 확인한다. P는 실패 고정·해제, H는 최근 20개 요약, Enter는 현재 문서의 계약 위치 또는 정적 진단 위치 이동, R은 승인 후 전 사례 재검사다. 탭을 다시 열어도 재실행하지 않는다.
- 고정 입력의 복구와 기준 대비 변화는 독립적이다. 고정 후 애초에 통과하던 입력이 회복되면 unchanged와 복구를 동시에 볼 수 있다. 미관측 값은 복구로 세지 않는다.
- 실제 VS Code 화면·작은 터미널 폭·표시 지연·사람의 탐색 시간은 후속 검증이다. 이전 계획의 네트워크 재동기화, 50 ms 표시 병합, 별도 RunStore는 이번 로컬 PoC 범위에서 보류했다. 아래 문서의 예상 예산과 출시 기준은 목표값이다.

---

# Inline Contracts · 검증 터미널 구현 계획

2026-12-09 · 설계 브랜치 `design/terminal-ide` · 기준 v0.3.0 · 제안 버전 v0.4.0

**첫 사용자가 해결할 문제**는 “터미널에서 통과했다고 나온 코드가 지금 편집 중인 코드와 같은가?”이다. VS Code의 전용 터미널에서 실패한 입력을 선택하면 해당 버전의 줄로 이동하고, 수정 후 같은 입력이 어떻게 바뀌었는지 확인한다. 사용자와 AI agent가 같은 실행을 가리킬 수 있게 만든다. 기존 일반 셸과 나란히 연다.

**결정**은 로컬 한 파일, 활성 검증 세션 하나, 메모리 기록, 기존 TypeScript 검사기, VS Code Pseudoterminal이다. 첫 출하에서는 서버·계정·모델·새 런타임 의존성이 필요 없다. 이 문서는 설계와 검증 명세다. 아래 실험은 기존 엔진과 순서 모형에서 수행했다.

## 1. 기술 탐색에서 추린 설계 재료

먼저 공식 API, 최근 에이전트 개발 환경, 터미널 프로토콜, 비교 기록 형식을 조사했다. 키워드별 채택 조건을 명시한다. 문서의 최신 기능을 현재 확장의 최소 VS Code 버전에서 쓸 수 있는지는 별도 호환성 시험에 포함한다.

| 관심사와 검색 키워드 | 활용과 제약 | 결정 |
|---|---|---|
| [VS Code Pseudoterminal, onDidWrite, handleInput, TerminalLinkProvider](https://code.visualstudio.com/api/references/vscode-api) | 확장 소유 터미널에 결과를 쓰고 입력과 링크를 받는다. handleInput에는 다른 확장의 sendText도 들어올 수 있다. | MVP. 입력과 승인 권한을 분리한다. |
| [Shell Integration, OSC 633, command detection, cwd, exit status](https://code.visualstudio.com/docs/terminal/shell-integration) | 지원 셸에서 명령 경계를 알아낸다. 종료 코드만으로 대상 버퍼·계약을 확정할 수 없다. | 일반 셸 연결은 명시적 실행 식별자가 있을 때만 후속 검토 |
| [PTY, VT, CSI, OSC, parser hooks](https://xtermjs.org/docs/guides/hooks/), libghostty WASM, terminal resize | 실제 셸에 필요하다. 검사 데이터에 제어문자가 섞이면 화면 해석이 달라진다. | 기존 VS Code 렌더러 사용. 외부 문자열은 표시용으로 이스케이프 |
| [LSP, diagnostics](https://microsoft.github.io/language-server-protocol/), CodeAction, CodeLens, Testing API, DAP | 에디터 진단·수정·테스트·디버깅을 연결할 지점이다. | 기존 DiagnosticCollection과 CodeAction부터 사용. 두 번째 편집기 수요가 생기면 LSP |
| [Agent sessions](https://code.visualstudio.com/updates/v1_109), [Git worktree](https://git-scm.com/docs/git-worktree), parallel agents | 같은 상대 경로가 다른 작업 트리에도 존재한다. 일부 Git 참조는 작업 트리 간에 공유된다. | 작업 폴더와 문서 URI로 격리. 병렬 agent 스케줄러는 보류 |
| [JSON-RPC, OpenRPC, framed stream, snapshot, seq, missed](https://github.com/herdrdev/herdr-core/blob/8519dde1a5ae0e341abaa4d01c3dd9928ff4240d/schema/README.md), status OSC 7501 | 프로그램 자체 보고, 실행 기록, 화면 출력을 각각 구분한다. | 로컬 단일 발행자와 bounded snapshot부터 도입 |
| [Workspace Trust](https://code.visualstudio.com/api/extension-guides/workspace-trust), cancellation, backpressure, process group | 작업공간 신뢰, 실행 권한, 자원 상한, 결과 게시 권한을 독립 검사한다. | 기존 정책을 모든 진입점에서 공유 |
| [SARIF 2.1.0](https://docs.oasis-open.org/sarif/sarif/v2.1.0/sarif-v2.1.0.html), fingerprint, differential testing, immutable snapshot | 발견 항목의 장기 식별과 개별 실행 식별은 수명이 다르다. | MVP는 버전 있는 JSON. CI 요청이 생기면 SARIF 변환 |
| SSH, WebSocket, Noise, CPace, session resume, remote attach | 원격 장치와 연속적 작업에 유리하나 인증·키 수명·복구·권한 회수 비용이 함께 생긴다. | 로컬 사용성 검증 뒤에 별도 실험 |

## 2. 세 저장소를 코드 수준에서 대조한 결과

### DoriTerm · dev @ f71b91a

[아키텍처 §4·9·10·12](https://github.com/sisyphuslabs/doriterm/blob/f71b91ac4ea3f267b787cc3dc655645d87c42640/docs/architecture.md)는 hc의 바이트 스트림을 전달하는 계층과 클라이언트 해석을 구분한다. 웹에서 libghostty WASM을 쓰며 원격 전송과 화면 상태의 경계가 명시돼 있다. [연결 저장소](https://github.com/sisyphuslabs/doriterm/blob/f71b91ac4ea3f267b787cc3dc655645d87c42640/apps/web/src/connection/store.ts)는 stale 연결과 복구 중 상태를 다룬다. [복구 시험](https://github.com/sisyphuslabs/doriterm/blob/f71b91ac4ea3f267b787cc3dc655645d87c42640/apps/web/src/connection/store-resume.test.ts)은 소켓 단절·재개 거절·절전 복귀를 구분한다.

**적용** — 터미널을 닫아도 편집기 세션은 유지한다. 다시 열면 현재 상태를 새로 읽는다. 화면 복원으로 명령 실행이나 코드 적용이 반복되지 않게 한다. 이전 통과 기록에는 명시적으로 ‘과거’ 표시를 한다.

### herdr-core · master @ 8519dde

[프로토콜](https://github.com/herdrdev/herdr-core/blob/8519dde1a5ae0e341abaa4d01c3dd9928ff4240d/schema/README.md)의 events.subscribe는 스냅샷을 주고 누락 시 missed로 재동기화한다. core 재시작 뒤 seq가 다시 시작한다. [출력 큐](https://github.com/herdrdev/herdr-core/blob/8519dde1a5ae0e341abaa4d01c3dd9928ff4240d/crates/herdr-core/src/holder/output.rs)와 [통합 시험](https://github.com/herdrdev/herdr-core/blob/8519dde1a5ae0e341abaa4d01c3dd9928ff4240d/crates/herdr-core/tests/holder_output.rs)은 출력이 폭주하거나 한 뷰어가 멈췄을 때 다른 작업의 진행과 종료 순서를 검사한다. [권한 모델](https://github.com/herdrdev/herdr-core/blob/8519dde1a5ae0e341abaa4d01c3dd9928ff4240d/docs/security.md)상 API 연결자는 계정 권한으로 명령과 파일을 다룰 수 있다.

**적용** — 화면 구독자와 실행 소유자를 분리한다. 화면이 느리면 중간 표시를 합치고 최종 판정은 원본 상태에서 복구한다. hc 접근 권한을 ‘읽기 전용’으로 가정하지 않는다. DoriTerm과 hc는 이미 클라이언트와 백엔드 관계다. 두 프로젝트를 동시에 설치하는 것을 MVP의 전제로 삼을 이유가 없다. 각 README에 명시된 AGPL-3.0과 Apache-2.0을 기록하고 이번에는 설계 패턴만 참조한다.

### InlineContracts · main @ f0fa249

| 기존 코드 | 재사용할 보장 | 이번 설계에서 메울 빈틈 |
|---|---|---|
| [extension.ts](../src/extension.ts) | 400 ms 편집 대기, 문서 버전 확인, 첫 완주 기준, 후보 검증과 최종 승인 | latest 하나와 화면 상태에 섞인 비교 로직을 공용 결과로 분리한다. |
| [session.ts](../src/session.ts) | WorkQueue 직렬화와 Revision 취소 | 같은 버전의 재실행과 terminal 재연결을 별도로 식별한다. |
| [evidence.ts](../src/evidence.ts), [check.cjs](../scripts/check.cjs) | 입력별 regression/existing/fixed/unchanged/unverified, 독립 기준 계약, 종료 코드 0/1/2 | 세션 첫 완주와 CLI 명시 기준을 결과에 구별해 표시한다. |
| [inspect.ts](../src/inspect.ts), [process.ts](../src/process.ts) | observe/advise/restrict/enforce, shell:false, 제한 환경, 64 KiB 출력 한도와 취소 | UI를 통해 runner를 바로 부르는 우회 경로를 막는다. |
| [기존 계획](PLAN.md), [검증 결과](VALIDATION.md) | 수명 검사 계획과 6개 환경의 합성 반례 | 이번 실험은 결과 귀속과 탐색을 평가한다. 언어 안전성, 자원 추적, Rust 동등성은 별도 평가한다. |

## 3. TRIZ로 만든 대안과 선택

이상적인 결과는 사용자가 같은 검사를 한 번만 실행하고, 터미널·코드 줄·agent 응답에서 같은 실패를 확인하며, 오래된 실행을 현재 성공으로 착각하지 않는 것이다.

| 안 | 모순과 TRIZ 조작 | 실현 방법 | 기각하거나 확대할 조건 |
|---|---|---|---|
| A. 일반 셸의 결과 링크 | 기존 습관 유지와 정확한 귀속. 24 중개, 2 추출 | 전용 CLI가 출력한 단기 ID를 허용 목록과 대조해 파일로 이동한다. 일반 로그는 탐색 힌트로만 사용한다. | 다른 셸·SSH가 필수일 때 재평가. ID만으로 미저장 본문 검증은 어렵다. |
| B. 검증 터미널 | IDE의 정확한 문맥과 키보드 흐름. 5 결합, 6 다용도, 23 피드백 | extension의 동일 검사에서 진단·터미널·JSON을 만든다. 실패 선택 → 줄 이동 → 수정 → 같은 입력의 전후 비교를 제공한다. | **채택**. 반례 탐색 시간이 줄지 않으면 간단한 IDE 명령만 유지한다. |
| C. 분리된 세션 서버 | IDE 종료 후 연속성과 작은 배포 규모. 1 분할, 15 동적화 | 별도 hc adapter에서 구독과 snapshot만 제공하는 중개 계층을 설계한다. 원시 연결을 뷰어에 주지 않는다. | 로컬 세션 손실이 실사용의 반복 장애로 확인될 때 착수한다. |
| D. 반례 고정 | 기록 보존과 민감 정보 최소화. 2 추출, 10 사전 조치, 35 변수 변경 | 사용자가 실패한 입력 하나를 세션 안에 고정한다. 이후 전체 계약 실행 중 해당 입력의 결과만 별도로 추적한다. | B에 결합한다. 사례가 사라지면 미확인으로 끝낸다. |

평가 기준은 순서대로 결과 귀속 35%, 첫 사용자 가치 25%, 구현 용이성 20%, 권한 최소화 15%, 원격 확장 5%다. 각 1~5점의 설계 추정치이며 측정값은 아니다. 점수는 가중합을 5로 나눈다.

| 안 | 귀속 | 가치 | 용이성 | 권한 | 원격 | 100점 |
|---|---:|---:|---:|---:|---:|---:|
| A | 2 | 3 | 5 | 4 | 3 | 64 |
| B+D | 5 | 5 | 4 | 5 | 2 | 93 |
| C | 4 | 4 | 2 | 2 | 5 | 67 |

B+D는 승인된 메모리 snapshot을 바로 읽을 수 있고 중복 실행이 없다. C는 연결 권한과 배포 단위가 늘어난다. 원격 재접속이 필수 요구로 바뀌면 가중치에 앞서 로컬 전용 후보를 탈락시킨다. 잘못된 문서에 쓰거나 권한을 넘는 안은 점수와 무관하게 제외한다.

## 4. 가설과 반례를 통한 여덟 차례 설계 검토

| 회차 | Ansatz와 반례 | 수정한 규칙 | 확인 방법 |
|---|---|---|---|
| 1 | 셸의 exit 0이면 편집기도 정상이다 → 저장본과 미저장본이 다르다. | origin과 문서 버전을 항상 표시하고 출처 간 최신 상태를 합치지 않는다. | 아래 실험 A |
| 2 | 파일명과 버전으로 충분하다 → 같은 파일 재실행, 다른 worktree, 닫고 다시 연 URI가 겹친다. | 세션 UUID, URI, 문서 버전, 실행 UUID를 비교한다. | 실험 B와 두 workspace fixture |
| 3 | 가장 최근 출력이 판정이다 → 취소 직전의 결과가 뒤늦게 도착한다. | 요청할 때 activeRunId를 바꾼다. 완료 시 소유권을 재검사한다. | 실험 B |
| 4 | 초록색 테스트 한 줄이면 충분하다 → restrict의 정적 성공과 계약 보류가 함께 생긴다. | native, contract, policy, completeness를 별도 필드로 둔다. | 실험 A의 미확인 5건 |
| 5 | 고정한 입력만 재검사하면 빠르다 → 다른 사례에 새 실패가 생긴다. | 전체 사례를 검사하고 출력만 고정 입력 중심으로 바꾼다. | 입력 10 해결과 입력 0 신규 실패를 동시 표시 |
| 6 | 터미널을 열 때 검사부터 다시 시작한다 → 부작용 있는 코드가 반복 실행된다. | 열기와 재연결은 현재 상태를 읽기만 한다. | 열기·닫기 100회에 추가 spawn 0회 |
| 7 | 링크와 키 입력은 사용자의 실행 승인이다 → 출력에 가짜 경로·제어문자가 있거나 다른 확장이 입력을 보낸다. | 허용된 이동만 즉시 처리하고 실행·적용은 VS Code 승인 경로를 사용한다. | 임의 OSC, 붙여넣기, sendText, 위조 ID 검증 |
| 8 | 마지막 성공을 계속 표시하면 편리하다 → 계약 교체·설정 변경 뒤 과거 성공이 남는다. | 편집 직후 pending, 세션 종료 시 기록·고정·링크를 폐기한다. 과거 행에는 실행·수정 권한이 없다. | sidecar·신뢰·profile 변경 및 재시작 시험 |

### 실험 A · 기존 엔진에서 실제 실행

Node 24.22.3에서 v0.3.0의 inspect와 compareCases를 호출했다. examples/range.js의 원본과 메모리에서만 `< 10`을 `<= 10`으로 바꾼 문자열에 원본 계약을 적용했다. 원본은 advise에서 pass, 편집본은 advise에서 fail이었다. 입력 10 한 건이 regression이고 나머지 네 건은 unchanged다. 같은 편집본을 restrict로 검사하자 unknown이며 5개 모두 unverified였다. 저장본 통과와 편집본 실패를 동시에 표시해야 한다. 이 시험은 엔진 수준이며 새 UI는 구현 전이다.

### 실험 B · 완료 순서 전수 열거

A는 문서 v1, B는 v2, C는 같은 v2의 재검사다. 요청 순서 A→B→C를 고정하고 각 완료가 자기 요청 뒤에 온다는 조건으로 여섯 사건을 모두 열거했다. 마지막에 유효한 실행은 C다. 마지막 완료를 채택하면 15개 중 7개, 문서 버전만 걸러도 5개가 틀린다. 활성 실행까지 비교하면 0개다. 다음 코드는 Node에서 재현할 수 있다.

```js
// 0,1,2 are requests. 3,4,5 are their respective completions.
const totals = { schedules: 0, last: 0, version: 0, active: 0 }
function visit(order) {
  if (order.length === 6) {
    const done = order.filter(x => x >= 3)
    totals.schedules++
    if (done.at(-1) !== 5) totals.last++
    if (done.filter(x => x !== 3).at(-1) !== 5) totals.version++
    if (done.filter(x => x === 5).at(-1) !== 5) totals.active++
    return
  }
  for (let x = 0; x < 6; x++) {
    if (order.includes(x)) continue
    if (x > 0 && !order.includes(x < 3 ? x - 1 : x - 3)) continue
    visit([...order, x])
  }
}
visit([])
console.log(totals)
```

세 번째 규칙은 마지막 요청이 C로 확정된 모형의 기준 판정이다. 실제 WorkQueue는 직렬이다. 이 수치는 기존 제품의 버그 발생률을 뜻하지 않는다. 후속 비동기 전달에서 허용할 게시 조건을 검토한 결과다. 구현 시험에서는 각 접두 구간의 현재 요청과 취소·실패까지 비교해야 한다.

## 5. 사용자가 경험할 한 사이클

1. 신뢰한 로컬 작업공간에서 기존 ‘현재 파일 검증 시작’을 실행한다. 선택 명령 ‘검증 터미널 열기’가 별도 탭을 만든다. 세션이 없다면 시작 안내만 표시한다.
2. 원본 통과 후 3행을 수정한다. 터미널은 즉시 직전 실행을 과거로 바꾸고 새 문서 버전이 대기 중임을 표시한다. 언어 검사와 사례가 끝나는 순서대로 갱신한다.
3. 사용자는 실패한 행을 선택해 입력 10을 고정한다. Enter로 해당 편집 줄을 열고 수정한다. anchor가 중복되거나 사라지면 문서만 열고 위치 미상으로 둔다.
4. 수정 후 원래 기준과 일치하면 ‘기준과 동일’로 표시한다. 고정한 실패에 대해서는 ‘직전 실패에서 복구’라고 별도로 표시한다. 다른 실패가 있으면 전체 판정은 계속 실패다.
5. agent는 기존 CLI의 선택형 JSON 보고서에서 같은 의미의 caseId와 실행 출처를 확인한다. 독립 CLI는 디스크 파일을 읽으며 IDE 미저장 버퍼와 같은 실행을 공유하려면 IDE의 ‘현재 검증 결과 복사’로 내보낸 JSON을 받아야 한다.

**화면 예시** · 제안된 표시이며 실제 녹화 결과는 아니다.

```text
Inline Contracts   range.js   BUFFER v18   advise   run 8a22
Native accepted   Contract fail   5/5 observed   Session base v17
> [3] input "10"   expected false   actual true   NEW FAILURE
Enter 이동    P 반례 고정    R 재검사 요청    H 기록    ? 도움말
```

| 키 | 효과 | 경계 |
|---|---|---|
| ↑/↓, Enter | 결과 선택과 현재 위치 이동 | 현재 세션에서 발급한 참조만 사용. 오래된 참조는 이동 대신 재검사 안내 |
| P | 입력 한 개의 고정·해제 | 현재 계약의 관측된 실패만 고정. 원래 전체 판정 보존 |
| R | 현재 문서 전체 재검사 요청 | 버전과 정책을 표시하는 확인 창에서 승인 후 기존 queue로 전달. 중복 요청 합치기 |
| H, ?, Esc | 최근 기록·도움말·현재 화면 | 외부 명령 실행 없음. 기본 모드에서 일반 문자나 붙여넣기는 무시 |

## 6. 설계와 데이터 계약

```mermaid
flowchart TD
    E["편집, 재검사 요청"] --> G["세션과 정책 검사"]
    G --> Q["WorkQueue / Revision"]
    Q --> I["inspect"]
    I --> R["버전 확인 및 결과 저장"]
    R --> D["진단과 Quick Fix"]
    R --> T["검증 터미널"]
    R --> J["명시적 JSON 복사"]
    T --> N["실행 ID로 위치 확인"]
    N --> E2["편집기 이동"]
    C["CLI 디스크 검사"] --> I2["같은 inspect와 보고서 변환"]
    I2 --> A["Agent JSON"]
```

### 공통 결과와 서로 다른 권한

- `src/report.ts`에 순수 함수 buildReport를 둔다. 입력은 snapshot metadata, inspect 결과, 기준의 종류와 관측 행이다. 출력은 화면에 종속되지 않는 구조다. CLI와 편집기는 같은 변환 함수와 compareCases를 사용한다.
- `src/runStore.ts`는 begin, publishNative, finish, invalidate, subscribe, snapshot, dispose를 제공한다. sessionId와 runId는 각각 새 UUID다. seq는 세션 내에서만 증가한다. begin은 기존 실행을 무효화한 뒤 새 ID를 발급한다. publish 때 세션·문서·버전·실행·signal·trust를 모두 재확인한다. finish 뒤 도착한 native 이벤트는 버린다.
- `src/terminal.ts`에서 createTerminal({name, pty})를 사용한다. open 시 구독하고 준비 후 첫 화면을 그린다. close는 뷰만 정리한다. 창 크기 변경 시 현재 snapshot으로 다시 그린다. 세션이 끝나면 화면과 메모리 기록을 비우고 기존 링크를 무효화한다.
- `scripts/check.cjs`는 기존 출력과 종료 코드를 유지하고 `--report-v1`을 선택한 경우에만 축약 JSON을 반환한다. baseline 비교의 missing/changed 및 종료 코드 2를 보존한다. 인자·파싱 오류도 이 모드에서 기계 판독 가능한 error로 변환한다. agent가 제공한 JSON을 실행 명령으로 역직렬화하지 않는다.

아래는 **형식의 일부를 보여 주는 예시**다. 외부 복사용 기본값은 원문과 경로를 생략한다.

```json
{
  "schema": "inline-contracts/report/1",
  "origin": "buffer",
  "sessionId": "f92dcd37-1ea3-42fc-9e06-f4a5b6961234",
  "runId": "8a221884-8efe-4a54-ad90-8d60002cad4a",
  "seq": 24,
  "version": 18,
  "baseline": {"kind":"session","version":17},
  "policy": {"mode":"advise","decision":"advisory"},
  "native": "accepted",
  "state": "fail",
  "observed": 5,
  "total": 5,
  "focus": {"caseId":"c5","status":"regression","expected":false,"actual":true,"line":3}
}
```

caseId는 기준 계약의 고정 순번으로 정한다. 예를 들어 c5는 다섯 번째 입력이다. 내부 매칭은 정확한 input 문자열로 한다. 계약 순서가 서로 다른 별도 실행 사이에서 caseId 단독 조인은 금지한다. 독립 CLI는 origin=disk, version=null, baseline.kind=explicit 또는 none을 쓴다. 줄 번호는 1부터 시작하고 불명확하면 null이다. 실제 API는 모든 사례의 축약 rows도 포함하고 focus는 해당 행을 가리킨다. 전송과 저장은 사용자가 요청할 때만 한다.

### 상태와 실패 처리

| 조건 | 화면 | 허용 동작 |
|---|---|---|
| 시작 전·편집 직후 | idle 또는 pending, 과거 결과 표시 | 현재 결과로 적용 금지 |
| native 수락 후 계약 진행 | 정적 검사 완료, 실행 중 | 취소, 위치 확인 |
| 정적 전용 또는 계약 없음 | checked, 계약 없음 | 정적 근거만 사용 |
| 계약 중 일부 실패 후 시간 초과 | fail, 관측 n/N, 남은 입력 미확인 | 확인된 반례 유지, 전체 성공 금지 |
| restrict 또는 enforce에 의한 보류 | 기존 rejected 우선, 나머지는 unknown과 사유 | 하위 모드 자동 전환 금지 |
| 고정 입력이 복구됐으나 다른 실패 발생 | 복구와 신규 실패 동시 표시 | 신규 실패 우선, 후보 자동 적용 금지 |
| 취소·문서 닫힘·세션 교체 | obsolete 또는 disposed | 과거 사건으로 최신 상태 수정 금지 |

**비교축 두 개**를 유지한다. 세션 첫 완주와 현재를 비교하는 기존 판정은 그대로 둔다. 고정 시점 실패와 현재의 관측값은 보조 설명에만 쓴다. 처음 통과 → 실패 → 재통과는 기준 대비 unchanged이면서 고정 실패 대비 복구다. 기준 관측이 없는 경우 최초 실패를 신규 회귀로 단정하지 않는다.

### 자원과 권한

- 활성 세션 하나, 터미널 하나, 과거 요약 최대 20건과 직렬화 크기 합계 256 KiB 중 먼저 닿는 상한을 적용한다. 과거 요약에는 코드·stdout·stderr·절대경로·원본 입력을 담지 않는다. 현재 사례만 승인된 세션 메모리에서 읽는다.
- 화면 쓰기는 50 ms 단위로 합친다. 최신 snapshot과 종료 상태를 보존한다. 좁은 화면은 핵심 판정부터 출력한다. seq 중복은 무시하고 누락 시 snapshot을 다시 읽는다. 실제 VS Code 스크롤백이 남을 수 있으므로 처음부터 민감한 값은 기본 축약한다. 예시의 원문 입력은 사용자가 펼친 상태다.
- 외부 문자열은 VT 제어 시퀀스, 줄바꿈, 방향 제어문자를 가시적 표기로 바꾸고 길이를 제한한다. 렌더러가 직접 만든 제어문자만 사용한다. 원시 stdout과 셸 명령을 섞지 않는다. 이동 대상은 내부 문서 객체와 검증한 범위에서만 찾는다.
- 세션 종료 시 구독·타이머·취소 핸들·고정 상태를 정리한다. 실패한 후보나 취소된 후보는 활성 검사와 기준에 등록하지 않는다. 실행·모델 전송·파일 적용은 각각 기존 승인 절차로만 진행한다.

## 7. 구현 순서와 출하 게이트

1인 개발, 현행 Linux와 Node 환경을 가정한 **7~10 작업일 추정**이다. 일정은 기술 검증의 결과에 따라 조정한다.

| 단위 | 변경 파일과 산출물 | 완료 기준 |
|---|---|---|
| PR 1 · 1~2일 | src/report.ts, src/evidence.ts, scripts/check.cjs, test/report.test.cjs | 기존 CLI 형태·종료 코드 보존. 선택 JSON의 분류와 에디터 분류 일치. 계약 누락·부분 실패·기준 없음 포함 |
| PR 2 · 2일 | src/runStore.ts, src/session.ts, src/extension.ts, test/run-store.test.cjs | 15개 순서와 모든 접두 구간, 재시작·신뢰 변경·같은 URI 재열기에서 오래된 게시 0건. 실제 직렬 큐와 fake scheduler 양쪽 시험 |
| PR 3 · 2~3일 | src/terminal.ts, package.json, test/terminal.test.cjs | 명령으로 열기, 실패 선택·고정·이동·재검사·복구. 키 분할·붙여넣기·resize·닫기·다시 열기 시험 |
| PR 4 · 1일 | test/editor.test.cjs, test/host.cjs, 기존 CLI fixture | 실제 VS Code 최소 지원판과 현재 사용판에서 smoke test. 입력 10 복구와 입력 0 실패 동시 표현. 승인 없이 추가 실행 0건 |
| PR 5 · 1~2일 | docs/VALIDATION.md, README.md, dist VSIX | 패키지 설치 시험, 반복 성능과 사용자 과제 기록, 변경 파일 검증 및 브랜치 push |

### 반증 가능한 지표

| 질문 | 측정 절차 | 제안 통과선 |
|---|---|---|
| 터미널 때문에 느려지는가 | 같은 호스트에서 뷰 닫힘/열림 순서를 교차해 각 30회. inspect 완료→화면 쓰기 요청과 실제 표시를 구분한다. | 완료→쓰기 요청 p95 100 ms 이하, 뷰 열기만으로 추가 검사 0회 |
| 잘못된 결과를 쓰는가 | 연속 편집과 재검사 1,000개 생성 순서, 실패·취소·재연결 삽입 | stale 게시·자동 적용·다른 문서 이동 0건. 종결 이벤트 유실 0건 |
| 자원이 남는가 | 탭 열기·닫기 100회, 출력 상한 초과·타임아웃·폐기 뒤 listener와 자식 수 측정 | 구독 및 자식 수 기준 복귀, 기록 상한 유지 |
| 실제 작업이 빨라지는가 | 5명 이상, 난이도가 같은 과제 2세트, 기존 방식과 새 방식을 교차 사용. 실패 확인→정확한 줄 선택 시간과 오판 기록 | 개인별 중앙값 개선율의 중앙값 20% 이상, 오판 증가 0건. 탐색적 평가로 보고 |
| agent의 판단은 일관적인가 | 같은 fixture와 같은 기준을 주고 기존 CLI·선택 JSON·편집기 결과를 대조한다. | 확인된 실패 누락과 unknown→pass 변환 0건. 근거가 다른 경우 출처 구분 필수 |

출하 중단 조건은 승인 우회, 버전 오귀속, 민감 정보 유출, 기존 CLI 호환성 파괴다. 새 명령을 등록하지 않는 방식으로 뷰를 비활성화할 수 있게 한다. 사용자 시간 단축이 없으면 전용 터미널을 축소하고 공통 결과 변환과 반례 고정만 남긴다.

## 8. 다음 선택지와 적용 조건

- **일반 셸이 필요한 경우** — CLI가 결과와 함께 명시적으로 내보낸 보고서를 사용자가 선택해 읽는다. 자동 로그 감시를 피한다. 외부 파일은 표시 전용이며 실행·수정 권한을 주지 않는다.
- **원격 재접속이 필요한 경우** — 별도 실험 브랜치에서 hc의 API 버전을 고정한다. snapshot과 missed, 재시작, 지연 구독자, 원격 경로 매핑부터 계약 시험한다. 뷰어에는 최소화한 결과만 전달한다. 인증과 전송은 독립 검토한다.
- **메모리·자원 검사가 추가되는 경우** — 같은 runId에 획득 위치·종료 의무·미확인 경로를 부가한다. 미확인 GC·FFI를 성공으로 승격하지 않는다. [자원 수명 계획](Resource_Lifetime_Plan_KO.md)과 연결한다.

첫 구현은 PR 1의 JSON 호환성 테스트부터 시작한다. 사용자가 확인할 첫 완성 시나리오는 “저장본은 통과하고 편집본은 실패한다. 입력 10을 고정하고 고친 뒤 전체 다섯 사례와 고정 입력의 복구를 함께 확인한다”이다.
