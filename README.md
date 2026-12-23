# 大咪体重日记

[打开日记](https://springmirage.github.io/dami-weight-diary/)

网页与 Android WebView 共用一个站点。称重数据按毫克保存，展示与 CSV 导出使用克。记录及备注公开可见。

网页和 Android 共用家庭同步接口。记录及备注可公开查看，新增、修改需家庭密码，保存以服务器确认为准。前台每约 5 秒刷新，恢复前台立即读取。断网时保留当前表单，不建立离线队列。旧版尚未匹配的记录保留待核对。

records.json 只保留迁移时的历史快照。请从日记的历史记录页导出最新 CSV，勿将旧快照导回线上。

网页源码在 source/，执行 npm install 和 npm run build 更新发布文件。Android 源码在 android/。
