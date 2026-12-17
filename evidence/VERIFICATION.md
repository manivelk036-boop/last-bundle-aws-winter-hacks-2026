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
| Windows Docker + SAM end to end | **Not run here.** Use the Windows README and repeat the acceptance test on a Windows computer with Docker before filming. |
| AWS cloud or real volunteers | Not used. No paid tools, cloud credentials, public hosting, or field deployment. |

Each race checked both HTTP outcomes and the server’s single stored completion event. The same Lambda `Handler` processed API Gateway-style events in the Java adapter. This verifies the logic and DynamoDB conditional write without claiming that the Lambda container ran here. The local test used an eight-second TTL to save time; the Windows demo uses twelve seconds.

Evidence files: `concurrency.txt`, `jar-concurrency.txt`, `api-restart.txt`, `maven.txt`, `sam-validate.txt`, `sam-build.txt`, `sam-runtime.txt`, `ui-test.txt`.
