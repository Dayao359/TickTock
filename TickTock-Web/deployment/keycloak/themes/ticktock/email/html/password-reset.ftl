<#import "ticktock-action.ftl" as mail>
<@mail.render label=(locale.language == "zh")?then("设置新密码", "Set a new password") />
