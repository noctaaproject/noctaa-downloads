# noctaa — instalador de Windows

Este repositorio público contiene únicamente la aplicación de escritorio y el proceso de compilación.
La web, la API, las credenciales y los datos de noctaa se mantienen en el repositorio privado original.

## Publicación

1. Crear un repositorio público llamado `noctaa-downloads` bajo `noctaaproject`, con rama `main`.
2. Subir esta estructura conservando la carpeta `.github/workflows` y la carpeta `windows`.
3. Ir a la pestaña Actions, esperar la ejecución noctaa - Windows installer. Si no empezó, seleccionar el flujo y pulsar Run workflow para main.
4. Verificar el resultado verde y que Releases muestre el archivo noctaa-Setup.exe. Probar el enlace público sin iniciar sesión.
5. Instalar y comprobar inicio de sesión y reproducción en Windows antes de publicar el botón de descarga en la web.

La compilación de Electron ocurre en GitHub Actions. El usuario final solo descarga y ejecuta el instalador; Node.js y npm no son necesarios. Windows x64. El instalador no se firma sin un certificado de firma de código, así que Windows puede mostrar un aviso de reputación.
La aplicación de escritorio conserva la URL original y su perfil local. La web se actualiza automáticamente al despliegue habitual.
Para publicar otra versión del instalador, incrementar `windows/package.json` version y repetir la compilación.
