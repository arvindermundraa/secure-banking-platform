package com.arvinder.banking;

import static org.assertj.core.api.Assertions.assertThat;

import com.arvinder.banking.domain.Role;
import com.arvinder.banking.security.JwtService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;

/** Runs on a real servlet container: MockMvc skips the /error dispatch that can change the status. */
@SpringBootTest(webEnvironment = WebEnvironment.RANDOM_PORT)
class HttpStatusTest {
    @Autowired TestRestTemplate http;
    @Autowired JwtService jwt;

    private HttpStatusCode getStatus(String path, String token) {
        HttpHeaders headers = new HttpHeaders();
        if (token != null) {
            headers.setBearerAuth(token);
        }
        return http.exchange(path, HttpMethod.GET, new HttpEntity<>(headers), String.class).getStatusCode();
    }

    @Test
    void errorStatusesReachTheClientUnchanged() {
        String customer = jwt.issue("customer", Role.CUSTOMER.name());
        assertThat(getStatus("/api/admin/users", customer)).isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(getStatus("/api/no-such-path", customer)).isEqualTo(HttpStatus.NOT_FOUND);
        assertThat(getStatus("/api/admin/users", null)).isEqualTo(HttpStatus.UNAUTHORIZED);
        assertThat(getStatus("/error", null)).isEqualTo(HttpStatus.UNAUTHORIZED);
    }
}
