# 大咪体重日记

[打开日记](https://springmirage.github.io/dami-weight-diary/)

大咪、糯米、布丁、汤圆（小白）和肉松的称重记录。网站从仓库根目录发布，公开记录位于 `records.json`，内部精度为毫克。页面可录入克或千克，历史及导出按克显示。

新增和修改默认留在当前浏览器。要发布到其他设备，在「历史记录」中选择「同步到 GitHub」，使用仅对此仓库有 Contents 读写权限的细粒度令牌。同步会更新公开的 `records.json`，令牌仅用于当次请求。

`source/` 是网页源文件，执行 `npm install` 和 `npm run build` 可更新发布文件。`android/` 是只打开上述站点的 WebView 源码。
