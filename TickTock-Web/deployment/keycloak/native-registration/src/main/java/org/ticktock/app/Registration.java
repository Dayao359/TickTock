package org.ticktock.app;

import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.FormParam;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import jakarta.ws.rs.ext.Provider;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.util.HexFormat;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Pattern;
import org.keycloak.email.EmailException;
import org.keycloak.email.EmailSenderProvider;
import org.keycloak.events.EventBuilder;
import org.keycloak.events.EventType;
import org.keycloak.models.KeycloakSession;
import org.keycloak.models.ModelDuplicateException;
import org.keycloak.models.RealmModel;
import org.keycloak.models.SingleUseObjectProvider;
import org.keycloak.models.UserCredentialModel;
import org.keycloak.models.UserModel;
import org.keycloak.policy.PasswordPolicyManagerProvider;
import org.keycloak.services.messages.Messages;
import org.keycloak.userprofile.UserProfile;
import org.keycloak.userprofile.UserProfileContext;
import org.keycloak.userprofile.UserProfileProvider;
import org.keycloak.userprofile.ValidationException;

@Provider
@Consumes(MediaType.APPLICATION_FORM_URLENCODED)
@Produces(MediaType.APPLICATION_JSON)
public final class Registration {
    private static final SecureRandom RANDOM = new SecureRandom();
    private static final int TTL = 600;
    private static final Pattern USERNAME = Pattern.compile("(?:[A-Za-z0-9_]|[\\p{IsHan}&&\\p{L}]){1,6}");
    private final KeycloakSession session;
    private final RealmModel realm;

    Registration(KeycloakSession session) {
        this.session = session;
        this.realm = session.getContext().getRealm();
    }

    private boolean enabled() {
        return "ticktock".equals(realm.getName()) && realm.isEnabled() && realm.isRegistrationAllowed()
                && realm.isVerifyEmail() && !realm.isDuplicateEmailsAllowed()
                && "true".equals(realm.getAttribute("ticktock.native-registration"));
    }

    private static Response reply(int status, String key, String value) {
        return Response.status(status).header("Cache-Control", "no-store").entity(Map.of(key, value)).build();
    }

    private static String hash(String input) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(input.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) { throw new IllegalStateException(e); }
    }

    private String key(String value) { return "tt-register:" + realm.getId() + ":" + value; }

    // Atomic slots bound repeated requests even when multiple UAC nodes receive them.
    private boolean reserve(String bucket, int limit, int seconds) {
        for (int slot = 0; slot < limit; slot++) {
            if (session.singleUseObjects().putIfAbsent(key(bucket + ":" + slot), seconds)) return true;
        }
        return false;
    }

    @POST @Path("code")
    public Response code(@FormParam("email") String raw) {
        if (!enabled()) return reply(404, "error", "unavailable");
        String email = raw == null ? "" : raw.strip().toLowerCase(Locale.ROOT);
        if (email.length() > 191 || !email.matches("^[^@\\s<>(),;:]+@[^@\\s<>(),;:]+[.][^@\\s<>(),;:]+$") || email.chars().anyMatch(Character::isISOControl)) {
            return reply(400, "error", "invalid_email");
        }
        String ip = session.getContext().getConnection().getRemoteAddr();
        if (!reserve("ip:" + hash(ip), 15, 600) || !reserve("minute:" + hash(email), 1, 60)
                || !reserve("hour:" + hash(email), 6, 3600)) return reply(429, "error", "rate_limited");

        String request = UUID.randomUUID().toString();
        String otp = String.format(Locale.ROOT, "%08d", RANDOM.nextInt(100_000_000));
        if (session.users().getUserByEmail(realm, email) == null) {
            try {
                String body = "你的 TickTock 注册验证码是 " + otp + "，10 分钟内有效。";
                session.getProvider(EmailSenderProvider.class).send(realm.getSmtpConfig(), email, "TickTock 注册验证码", body, null);
            } catch (EmailException e) { return reply(503, "error", "mail_unavailable"); }
            session.singleUseObjects().put(key(request), TTL, Map.of("email", email, "digest", hash(request + otp)));
        }
        return reply(202, "request", request);
    }

    @POST @Path("complete")
    public Response complete(@FormParam("request") String request, @FormParam("code") String otp,
            @FormParam("username") String rawName, @FormParam("password") String password) {
        if (!enabled()) return reply(404, "error", "unavailable");
        if (request == null || !request.matches("[0-9a-f-]{36}") || otp == null || !otp.matches("[0-9]{8}"))
            return reply(400, "error", "invalid_code");
        SingleUseObjectProvider cache = session.singleUseObjects();
        Map<String,String> check = cache.get(key(request));
        if (check == null || !reserve("attempt:" + request, 5, TTL)
                || !MessageDigest.isEqual(hash(request + otp).getBytes(StandardCharsets.US_ASCII),
                        check.get("digest").getBytes(StandardCharsets.US_ASCII))) return reply(400, "error", "invalid_code");
        if (rawName == null || !USERNAME.matcher(rawName).matches())
            return reply(400, "error", "invalid_username");
        String name = rawName.toLowerCase(Locale.ROOT);
        if (password == null || password.length() < 8 || password.length() > 256)
            return reply(400, "error", "invalid_profile");
        if (session.getProvider(PasswordPolicyManagerProvider.class).validate(name, password) != null)
            return reply(400, "error", "password_policy");

        String email = check.get("email");
        var client = realm.getClientByClientId("ticktock-mobile");
        if (client == null || !client.isEnabled()) return reply(404, "error", "unavailable");
        session.getContext().setClient(client);
        UserProfile profile = session.getProvider(UserProfileProvider.class).create(UserProfileContext.REGISTRATION,
                Map.of(UserModel.USERNAME, List.of(name), UserModel.EMAIL, List.of(email)));
        try {
            profile.validate();
            if (cache.remove(key(request)) == null) return reply(400, "error", "invalid_code");
            UserModel user = profile.create();
            user.setEnabled(true);
            user.setEmailVerified(true);
            if (!user.credentialManager().updateCredential(UserCredentialModel.password(password))) {
                session.getTransactionManager().setRollbackOnly();
                return reply(400, "error", "password_policy");
            }
            new EventBuilder(realm, session, session.getContext().getConnection()).client(client)
                    .event(EventType.REGISTER).user(user).success();
            return reply(201, "status", "created");
        } catch (ValidationException ex) {
            session.getTransactionManager().setRollbackOnly();
            if (ex.getErrors().stream().anyMatch(error -> Messages.USERNAME_EXISTS.equals(error.getMessage())))
                return reply(409, "error", "username_taken");
            return reply(400, "error", "invalid_profile");
        } catch (ModelDuplicateException ex) {
            session.getTransactionManager().setRollbackOnly();
            return reply(400, "error", "invalid_profile");
        }
    }
}
