# 大咪体重日记

[打开日记](https://springmirage.github.io/dami-weight-diary/)

网页与 Android WebView 共用一个站点。称重数据按毫克保存，展示与 CSV 导出使用克。记录及备注公开可见。

家庭同步接口未配置时仅展示 records.json，禁止新增和修改。接入后由家庭服务器校验密码，保存成功后各设备自动拉取最新列表。浏览器不写入新记录，旧版尚未匹配的记录保留待核对。

网页源码在 source/，执行 npm install 和 npm run build 更新发布文件。Android 源码在 android/。