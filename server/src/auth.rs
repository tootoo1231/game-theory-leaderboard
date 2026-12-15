use axum::http::{header::AUTHORIZATION, HeaderMap};
use subtle::ConstantTimeEq;

pub fn is_authorized(headers: &HeaderMap, expected: &str) -> bool {
    let Some(value) = headers.get(AUTHORIZATION).and_then(|v| v.to_str().ok()) else {
        return false;
    };
    let Some(token) = value.strip_prefix("Bearer ") else {
        return false;
    };
    bool::from(token.as_bytes().ct_eq(expected.as_bytes()))
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::http::HeaderValue;

    #[test]
    fn accepts_only_the_exact_bearer_token() {
        let mut headers = HeaderMap::new();
        assert!(!is_authorized(&headers, "a-secure-token"));
        headers.insert(AUTHORIZATION, HeaderValue::from_static("Bearer wrong"));
        assert!(!is_authorized(&headers, "a-secure-token"));
        headers.insert(AUTHORIZATION, HeaderValue::from_static("Bearer a-secure-token"));
        assert!(is_authorized(&headers, "a-secure-token"));
    }
}
