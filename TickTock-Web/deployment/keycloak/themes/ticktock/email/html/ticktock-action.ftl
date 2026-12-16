<#ftl output_format="HTML" auto_esc=true>
<#import "template.ftl" as layout>
<#macro render label details="">
  <#local zh = locale.language == "zh">
  <@layout.emailLayout>
    <p><a href="${link}"><strong>${label}</strong></a><br>
    ${zh?then("也可以复制完整地址到浏览器打开：", "Or copy the full address into your browser:")}<br>
    <span style="overflow-wrap:anywhere;word-break:break-all">${link}</span></p>
    <#if details?has_content><p>${details}</p></#if>
    <p>${realmName} · ${zh?then("链接有效期", "Link valid for")} ${linkExpirationFormatter(linkExpiration)}</p>
    <p>${zh?then("如果这不是你的操作，请忽略这封邮件。", "If you did not request this, you can ignore this email.")}</p>
  </@layout.emailLayout>
</#macro>
