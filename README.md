# Inline Contracts 0.4.0

편집 중인 **미저장 단일 파일**에 언어 도구를 실행해 실제 오류를 표시한다. 입력·기대값을 등록하면 컴파일러가 수락한 프로그램에서도 동작 반례를 찾는다. 첫 환경은 데스크톱 VS Code 1.95+의 신뢰된 Linux workspace다.

## v0.4.0 · 검증 터미널 사용

1. 신뢰하는 Linux workspace에서 examples/range.js를 열고 명령 팔레트에서 **Inline Contracts · 현재 파일 검증 시작**을 승인한다. 원본 5개가 통과할 때까지 기다린다.
2. **Inline Contracts · 검증 터미널 열기**를 실행한다. 소스에서 `< 10`을 `<= 10`으로 고치면 버퍼의 c5가 regression이 된다.
3. 터미널에서 ↑/↓로 사례를 선택하고 P로 실패를 고정한다. Enter로 해당 줄로 이동해 원래대로 수정하면 고정 사례의 복구를 볼 수 있다.
4. R은 승인 후 전체 재검사, H는 최근 20개 요약, ?는 도움말, Esc는 복귀다. 일반 셸 명령은 실행하지 않는다. 세션을 종료하면 고정과 기록이 사라진다.

[터미널 설계 및 구현 범위](docs/TERMINAL_IDE_PLAN_KO.md)

## v0.3.1 · 커밋 기준 비교와 결과 공유

신뢰한 Git 저장소에서 소스와 계약을 먼저 커밋한다. 빌드 후 다음 명령을 실행한다.

```sh
npm run build
node scripts/check.cjs examples/range.js --against-head --report-v1
node scripts/check.cjs examples/range.js --against-head --static --report-v1
```

--against-head는 시작 시 HEAD 커밋을 고정하고 기준 프로그램과 현재 저장본에 HEAD 계약을 적용한다. 두 버전의 코드를 로컬에서 실행할 수 있다. indexStatus는 git add한 **계약**의 상태다. staged 소스 자체의 실행은 포함하지 않는다. contractStatus는 작업 디렉터리의 계약 상태다. 둘 중 하나라도 same이 아니면 검토가 필요하다. 비교 시 현재 코드의 확인된 오류는 종료 1, 결과 부족 또는 계약 차이는 2, 나머지 통과는 0이다. 잘못된 파일·계약이나 HEAD 부재는 검사 불가다. --static은 실행 모드를 최소 restrict로 좁힌다. enforce에서는 Git 호출도 보류한다.

--report-v1은 단일 실행 전용이다. state는 검사 결과이고 exitCode는 계약 무결성까지 반영한 CLI 판정이다. VS Code에서 ‘현재 검증 결과 복사’는 활성 편집 버퍼의 결과를 클립보드에 복사한다. 두 보고서 모두 원문, 경로, 입력 문자열을 생략한다. c1 등은 해당 기준 계약 안에서의 순번이다. 서로 다른 세션의 같은 순번만으로 같은 입력을 추정하지 않는다.

## 3분 시작

1. dist/inline-contracts-0.4.0.vsix를 VS Code의 **Extensions: Install from VSIX...** 로 설치한다.
2. examples 폴더를 신뢰된 workspace로 열고 Range.java, range.c 등 사용할 도구가 설치된 파일을 선택한다. **Inline Contracts · 현재 파일 검증 시작**을 실행하고 명령 및 사례를 검토한다.
3. range.c에서 n < 10을 n <= 10으로 바꾼 뒤 저장하지 않고 잠시 기다린다. 컴파일 성공 뒤에도 입력 10의 기대 false, 실제 true가 표시된다. 직접 고치거나 전구 메뉴에서 AI 후보를 만들어 검증할 수 있다.
4. **계약 없이 시작**하려면 별도의 새 C 파일을 저장하고 아래 함수에서 count를 counnt로 바꾼다. 같은 시작 명령을 실행하면 GCC의 원문 진단을 볼 수 있다. GCC가 단일 식별자 fix-it을 제공하면 전구의 **컴파일러 수정 제안 검증**으로 diff와 재검사를 거쳐 버퍼에 적용한다. 이 경로에는 모델 계정이 필요 없다.

```c
int value(int count) {
    return count;
}
```

## 언어별 검사 범위

| profile | 정적 검사/컴파일 | 계약 파일이 있을 때 |
|---|---|---|
| c / cpp | GCC/G++ C17·C++17, 기본 경고. 무계약은 syntax-only, 계약은 compile/link | 동일 binary로 각 사례 실행 |
| java | java -m jdk.compiler/com.sun.tools.javac.Main, -proc:none. 원래 파일명 유지 | default package에서 파일명과 같은 main 클래스 실행 |
| python | python3 -I와 compile. 구문 검사이며 타입 검사는 별도 | 임시 파일을 격리된 cwd에서 사례별 실행 |
| node | node --check. 단독 JS/CJS/MJS 구문 검사 | Node process에서 boolean 관측 |
| rust | rustc edition 2021. 무계약은 lib metadata, 계약은 단일 crate binary. E 코드, span, help 및 단일 MachineApplicable 제안 지원 | 같은 binary 실행. 이번 호스트에는 rustc가 없어 실제 compiler 연결 검증은 대기 |
| typescript | tsc --strict --noEmit --target ES2022. 프로젝트 tsconfig 미적용 | 정적 검사 전용. 등록 사례는 미완료 처리. 이번 호스트에는 tsc 미설치 |
| awk / 사용자 profile | 0.1의 명시적 실행 기능 | 읽기 승인한 sidecar의 사례 실행 |

원래 파일의 옆에 파일명 전체에 .contract.json을 붙인다. examples/range.c.contract.json처럼 profile, 유일한 anchor, 요구 설명, 1~5개의 고유한 문자열 input과 boolean expected를 둔다. 사용자 설정 inlineContracts.profiles에는 program, args(파일 및 입력 자리표시자 {file}, {input}), suffix를 지정한다. 워크스페이스 설정이 임의의 실행 프로그램을 추가하지 못하게 한다. compiler 진단은 도구가 가리킨 항목이며 계약 반례는 승인된 입력·기대값 비교다. 헤더·의존성 누락, 빌드 profile이 필요한 경우 실제 프로젝트 도구로 확인한다.

## v0.3.0 · 변경 전 계약과 비교

VS Code에서 검증을 시작하면 모든 입력을 끝까지 실행한 첫 문서 버전이 세션 기준이 된다. 이후 실패하면 상태 표시줄에 마우스를 올려 신규·기존·해결·미확인 개수를 본다. 신규 실패가 있으면 그 입력을 먼저 표시하고 같은 입력을 AI 수정 후보에 사용한다. 기준은 편집 중 메모리에만 유지된다. 계약을 바꾸면 세션이 끝나므로 계약 자체의 변경은 아래 CLI로 비교한다.

기준 파일과 그 옆의 계약을 신뢰할 수 있는 시점에 함께 복사한 후 실행한다. 아래 예제는 프로젝트 파일을 수정하지 않는다.

```sh
npm run build
work=$(mktemp -d)
cp examples/range.js.contract.json "$work/range.js.contract.json"
sed 's/< 10/<= 10/' examples/range.js > "$work/range.js"
node scripts/check.cjs "$work/range.js" --baseline examples/range.js
```

입력 10이 false에서 true로 바뀌어 comparison.counts.regression이 1이고 종료 코드는 1이다. 기준 파일과 현재 파일은 확장자가 같아야 한다. 기준 계약의 profile과 입력·기대값을 양쪽에 적용한다. 기본 advise에서 두 소스를 로컬 권한으로 실행하므로 신뢰하는 파일에 사용한다. restrict와 enforce는 양쪽에 동일하게 적용한다.

- result는 기준 계약으로 현재 코드를 검사한 결과다. comparison.cases는 입력별 previous, actual, expected, status를 제공한다. 실행 결과가 없으면 null이고 상태는 unverified다.
- comparison.contractStatus는 same, changed, missing 중 하나다. 입력 순서와 설명, anchor는 비교에서 제외한다. 비교 모드의 p50_ms와 p95_ms는 현재 파일 1회 측정값이다.
- 현재 코드 오류나 계약 실패는 1이다. 현재 검사가 통과해도 비교할 관측값이 부족하거나 계약이 바뀌거나 사라졌으면 2다. 두 검사 모두 비교 가능하고 현재 코드가 같은 계약을 만족하면 0이다. 인자 오류나 잘못된 JSON은 stderr와 2를 반환한다.

## 검증 및 개발

```sh
npm test
npm run package
node scripts/check.cjs examples/Range.java
node scripts/compare.cjs 30
node scripts/compare.cjs 30 --require-all
```

빌드에는 Node 22.13+, 패키징에는 Python 3이 필요하다. 비교 스크립트의 --require-all은 Rust와 TypeScript를 포함해 모든 프로필이 있어야 성공한다. 선택 도구가 없는 기본 실행은 unavailable을 결과에 기재한다. CLI 검사는 pass/checked에서 0, 동작 위반/소스에 귀속된 native 거부에서 1, 미완료에서 2를 반환한다. 진단과 결과는 JSON에 포함된다. 실제 편집기 시험은 npm run build 후 F5, 또는 code --extensionDevelopmentPath="$PWD" --extensionTestsPath="$PWD/test/host.cjs" "$PWD/examples"로 시작한다.

수정은 원본 파일을 자동 저장하지 않는다. 미신뢰 workspace에서는 실행을 비활성화한다. 임시 폴더와 시간 제한은 OS sandbox가 아니며 코드와 모델 후보는 로컬 사용자 권한으로 실행될 수 있다. 외부 모델 전송 및 후보 실행 전에 확인한다.

[개정 계획](docs/PLAN.md) · [설계](docs/DESIGN.md) · [실측 및 한계](docs/VALIDATION.md) · [대조 실험 원자료](docs/comparison.json)

### v0.2.1 실행 정책

VS Code 사용자 설정 `inlineContracts.executionMode`에서 모드를 선택한다. CLI는 예를 들어 `INLINE_CONTRACTS_MODE=restrict node scripts/check.cjs examples/range.js`로 정적 검사만 수행한다. 등록 계약이 보류되면 JSON의 `result.policy.decision`은 `contract-held`, 종료 코드는 2다. 기본값 advise는 로컬 실행을 허용한다. enforce는 격리 provider가 제공될 때까지 실행을 보류한다. 자세한 모드별 동작과 후속 검증 기준은 [구현 계획](docs/PLAN.md)에 있다.

## 프로젝트 자료

- [CLI 데모 영상 · 한국어, 25초](demo/Inline-Contracts-0.2.1.mp4)
- [구현 계획](docs/PLAN.md) · [자원 수명 관리 계획](docs/Resource_Lifetime_Plan_KO.md)
- [VS Code 설치 파일](dist/inline-contracts-0.4.0.vsix) · [버전별 배포 파일](dist/)
- [초기 개발 이력](dist/inline-contracts-0.2.1.bundle)에는 v0.2.1까지의 원본 Git 커밋 8개가 들어 있다.
