// The desktop client has one fixed HTTPS destination. It cannot be used as
// an arbitrary proxy. The same application origin binds all three steps.
use reqwest::{redirect::Policy, Client, RequestBuilder};
use serde::Deserialize;
use std::time::Duration;

const SERVICE: &str = "https://probenmaker-eingang.gvcqd9g8bz.chatgpt.site";
const ORIGIN: &str = "https://probenmaker.localhost";

#[derive(Deserialize)]
#[serde(tag = "kind", rename_all = "lowercase", deny_unknown_fields)]
pub enum Request {
    Challenge { digest: String },
    Status { id: String },
    Proposal { proof: String, data: String },
}

fn hex(value: &str) -> bool {
    value.len() == 64 && value.bytes().all(|c| c.is_ascii_hexdigit())
}

fn prepare(
    client: &Client,
    request: Request,
    secret: &str,
) -> Result<RequestBuilder, &'static str> {
    if !hex(secret) {
        return Err("invalid");
    }
    let builder = match request {
        Request::Challenge { digest } if hex(&digest) => client
            .post(format!("{SERVICE}/api/challenge"))
            .header("X-Patch-Digest", digest),
        Request::Status { id }
            if id.len() == 36 && id.bytes().all(|c| c.is_ascii_hexdigit() || c == b'-') =>
        {
            client.get(format!("{SERVICE}/api/status/{id}"))
        }
        Request::Proposal { proof, data }
            if data.len() <= 4 * 1024 * 1024 && proof.len() <= 160 =>
        {
            let patch: serde_json::Value = serde_json::from_str(&data).map_err(|_| "invalid")?;
            if patch["format"] != "probenmaker-vorschlag"
                || !patch.as_object().is_some_and(|fields| {
                    fields.keys().all(|key| {
                        matches!(
                            key.as_str(),
                            "format"
                                | "version"
                                | "proposalId"
                                | "taskId"
                                | "baseRevision"
                                | "create"
                                | "changes"
                        )
                    })
                })
            {
                return Err("invalid");
            }
            client
                .post(format!("{SERVICE}/api/proposals"))
                .header("Content-Type", "application/json")
                .header("X-Proof", proof)
                .body(data)
        }
        _ => return Err("invalid"),
    };
    Ok(builder
        .header("Origin", ORIGIN)
        .header("X-Status-Secret", secret))
}

#[tauri::command]
pub async fn inbox_request(
    request: Request,
    secret: String,
) -> Result<(u16, String, Option<String>), &'static str> {
    let client = Client::builder()
        .redirect(Policy::none())
        .https_only(true)
        .timeout(Duration::from_secs(12))
        .build()
        .map_err(|_| "offline")?;
    let mut response = prepare(&client, request, &secret)?
        .send()
        .await
        .map_err(|_| "offline")?;
    let retry = response
        .headers()
        .get("retry-after")
        .and_then(|v| v.to_str().ok())
        .map(str::to_owned);
    let mut body = Vec::new();
    while let Some(bytes) = response.chunk().await.map_err(|_| "offline")? {
        if body.len() + bytes.len() > 16384 {
            return Err("invalid");
        }
        body.extend_from_slice(&bytes);
    }
    Ok((
        response.status().as_u16(),
        String::from_utf8(body).map_err(|_| "invalid")?,
        retry,
    ))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_fixed_routes_and_proposal_payloads() {
        let client = Client::new();
        let secret = "1".repeat(64);
        let challenge = prepare(
            &client,
            Request::Challenge {
                digest: "a".repeat(64),
            },
            &secret,
        )
        .unwrap()
        .build()
        .unwrap();
        assert_eq!(challenge.url().as_str(), format!("{SERVICE}/api/challenge"));
        assert_eq!(challenge.headers()["Origin"], ORIGIN);
        assert!(challenge.body().is_none());
        assert!(prepare(
            &client,
            Request::Status {
                id: "../internal".into()
            },
            &secret
        )
        .is_err());
        for data in [
            r#"{"format":"probenmaker"}"#,
            r#"{"format":"probenmaker-vorschlag","probe":{}}"#,
        ] {
            assert!(prepare(
                &client,
                Request::Proposal {
                    proof: "test".into(),
                    data: data.into()
                },
                &secret
            )
            .is_err());
        }
    }
}
