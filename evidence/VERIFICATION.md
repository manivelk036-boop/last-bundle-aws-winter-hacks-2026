# Verification — Dec 17, 2026, IST
Source coding began after the 08:00 event kickoff. All records and pickup codes in this prototype are synthetic.

| Check | Result |
| --- | --- |
| Java 17 Maven build and unit tests | Corretto 17.0.21.1; package built; 3 tests passed. |
| DynamoDB Local concurrency | 3 clean runs over independent HTTP connections to two separate Java workers pointing at the same DynamoDB Local 1.25.1 table; all passed. Accepted/rejected calls overlapped, with measured launch skew under 1 ms. |
| Packaged executable JAR | Repeated the race through two workers using the actual shaded JAR; PASS. |
| Persistence within the demo | Restarting an API worker left the completion count at 1 because the same DynamoDB Local process stayed running. Stopping that in-memory database clears the run. |
| React build and browser | Production bundle compiled; Chromium tested the real local API end to end. The desktop test showed stale-code rejection and both B outcomes. The UI fit a 390 px viewport with no horizontal overflow. |
| AWS SAM CLI 1.175.0 | `sam validate --lint` and `sam build` passed. `sam local start-api` could not run here because there was no Docker/Finch runtime. |
| Windows Docker + SAM API acceptance test | **PASS**, Dec 17, 2026. Docker-backed Java 17 build and a full API verification run on Windows. See the output below. |
| AWS cloud or real volunteers | Not used. No paid tools, cloud credentials, public hosting, or field deployment. |

Each race checked both HTTP outcomes and the server’s single stored completion event. The same Lambda `Handler` processed API Gateway-style events in the Java adapter. The original two-worker tests used the standalone Java adapter and an eight-second TTL. The separate Windows run below used the SAM Lambda container and the default twelve-second demo window.

Evidence files: `concurrency.txt`, `jar-concurrency.txt`, `api-restart.txt`, `maven.txt`, `sam-validate.txt`, `sam-build.txt`, `sam-runtime.txt`, `ui-test.txt`.

## Windows SAM verification

Docker Desktop was running Linux containers with DynamoDB Local 1.25.1. `sam build --use-container` succeeded using the Java 17 build image. The local SAM API returned HTTP 200 for `GET /api/state`. The acceptance script ran against the Windows loopback API:

```text
> py -3 scripts\verify.py --runs 1
Run 1: A stale=409; B concurrent results=409 ALREADY_COMPLETED / 200 COMPLETED; launches 0.316 ms apart; completionCount=1
PASS: no-show, early reassignment, code format, wrong code, stale code, and exactly-one completion.
```

The first script attempt hit the 12-second window before its early-reassignment assertion; a retry passed. The launch timing measures the two client requests, not overlap inside the Lambda runtime. The original separate-worker test remains the cross-worker concurrency check. No AWS cloud deployment or field validation is claimed.
