<#import "ticktock-action.ftl" as mail>
<@mail.render label=(locale.language == "zh")?then("验证我的邮箱", "Verify my email address") />
