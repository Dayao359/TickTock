<#import "ticktock-action.ftl" as mail>
<#assign actions=[]>
<#list requiredActions![] as action><#assign actions=actions + [msg("requiredAction." + action)]></#list>
<@mail.render label=(locale.language == "zh")?then("继续完成账号设置", "Complete account setup") details=actions?join(" / ") />
