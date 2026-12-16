<#import "template.ftl" as layout>
<#assign actions = requiredActions![]>
<#assign setup = actionUri?has_content && !skipLink?? && !pageRedirectUri?has_content &&
    actions?size == 2 && actions?seq_contains("VERIFY_EMAIL") && actions?seq_contains("UPDATE_PASSWORD")>
<#assign done = (messageHeader!"") == "accountUpdatedTitle" && message.type == "success">

<@layout.registrationLayout displayMessage=false; section>
    <#if section == "header">
        <#if setup>${msg("ttSetupTitle")}
        <#elseif done>${msg("ttDoneTitle")}
        <#elseif messageHeader??>${kcSanitize(msg(messageHeader))?no_esc}
        <#else>${message.summary}</#if>
    <#elseif section == "form">
        <#if setup || done>
            <div class="tt-account" data-state="${setup?then('setup','done')}">
                <span class="tt-brand" lang="en">TickTock</span>
                <#if setup>
                    <p>${msg("ttSetupEmail")}</p>
                    <p>${msg("ttSetupPassword")}</p>
                    <a class="tt-action" href="${actionUri}">${msg("ttSetupContinue")}</a>
                <#else>
                    <p data-activation-summary="${msg('ttDoneActivation')}">${msg("ttDoneSummary")}</p>
                    <p>${msg("ttDoneNext")}</p>
                    <a class="tt-action tt-return" href="${(pageRedirectUri?has_content && !skipLink??)?then(pageRedirectUri, properties.ticktockHome)}">${msg("ttDoneReturn")}</a>
                </#if>
            </div>
            <script type="module" src="${url.resourcesPath}/js/account-setup.js"></script>
        <#else>
            <div id="kc-info-message">
                <p class="instruction">${message.summary}<#if actions?has_content>: <b><#list actions as action>${msg("requiredAction." + action)}<#sep>, </#list></b></#if></p>
                <#if !skipLink??>
                    <#if pageRedirectUri?has_content>
                        <p><a href="${pageRedirectUri}">${msg("backToApplication")}</a></p>
                    <#elseif actionUri?has_content>
                        <p><a href="${actionUri}">${msg("proceedWithAction")}</a></p>
                    <#elseif (client.baseUrl)?has_content>
                        <p><a href="${client.baseUrl}">${msg("backToApplication")}</a></p>
                    </#if>
                </#if>
            </div>
        </#if>
    </#if>
</@layout.registrationLayout>
