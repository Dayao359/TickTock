package org.ticktock.app;

import io.phasetwo.keycloak.nativeauth.endpoint.NativeAuthResource;
import io.phasetwo.keycloak.nativeauth.endpoint.NativeAuthResourceProviderFactory;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.NotFoundException;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import jakarta.ws.rs.ext.Provider;
import org.keycloak.models.KeycloakSession;
import org.keycloak.models.RealmModel;
import org.keycloak.services.resource.RealmResourceProvider;

/** Expose only the native login operations used by TickTock on the shared UAC. */
public final class NativeLoginFactory extends NativeAuthResourceProviderFactory {
    @Override
    public int order() { return super.order() + 1; }

    @Override
    public RealmResourceProvider create(KeycloakSession session) {
        return new RealmResourceProvider() {
            public Object getResource() {
                RealmModel realm = session.getContext().getRealm();
                if (realm == null || !realm.isEnabled() || !"ticktock".equals(realm.getName())) {
                    throw new NotFoundException();
                }
                return new Login(session);
            }
            public void close() { }
        };
    }

    @Provider
    @Produces(MediaType.APPLICATION_JSON)
    public static final class Login {
        private final NativeAuthResource upstream;

        Login(KeycloakSession session) { upstream = new NativeAuthResource(session); }

        @GET
        @Path("metadata")
        public Response metadata() { return upstream.metadata(); }

        @POST
        @Path("challenge")
        @Consumes(MediaType.APPLICATION_FORM_URLENCODED)
        public Response challenge() { return upstream.challenge(); }
    }
}
