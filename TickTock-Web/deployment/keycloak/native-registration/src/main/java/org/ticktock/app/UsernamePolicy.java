package org.ticktock.app;

import java.util.List;
import java.util.regex.Pattern;
import org.keycloak.userprofile.UserProfileAttributeValidationContext;
import org.keycloak.validate.SimpleValidator;
import org.keycloak.validate.ValidationContext;
import org.keycloak.validate.ValidationError;
import org.keycloak.validate.ValidatorConfig;

public final class UsernamePolicy implements SimpleValidator {
    private static final String ID = "ticktock-username-policy";
    private static final Pattern ALLOWED = Pattern.compile("(?:[A-Za-z0-9_]|[\\p{IsHan}&&\\p{L}]){1,6}");

    @Override
    public String getId() {
        return ID;
    }

    @Override
    public ValidationContext validate(Object input, String hint, ValidationContext context, ValidatorConfig config) {
        if (!"ticktock".equals(context.getSession().getContext().getRealm().getName())) {
            return context;
        }
        if (!(input instanceof List<?> values) || values.isEmpty() || !(values.get(0) instanceof String value)) {
            return context;
        }
        var user = UserProfileAttributeValidationContext.from(context).getAttributeContext().getUser();
        if (user == null || !value.equals(user.getUsername())) {
            if (!ALLOWED.matcher(value).matches()) {
                context.addError(new ValidationError(ID, hint, "error-username-invalid-character"));
            }
        }
        return context;
    }
}
