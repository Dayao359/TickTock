import { Link } from 'react-router-dom';
import { tr } from './language';
import { feedbackEmail } from './mobileConfig';

export default function Privacy({ embedded = false }: { embedded?: boolean }) {
  return (
    <main className={'mx-auto max-w-lg space-y-5 px-6 text-sm leading-relaxed ' + (embedded ? 'py-5' : 'py-12')}>
      {!embedded && <h1 className="text-2xl font-bold">{tr('隐私政策')}</h1>}
      <section>
        <h2 className="mb-1 font-bold">{tr('本地模式')}</h2>
        <p>{tr('昵称、头像、任务、清单、习惯、计时和偏好保存在当前浏览器的站点存储中。清除网站数据会删除本机档案。可在设置中导出 JSON 备份，能读取该文件的人也能读取其中内容。')}</p>
      </section>
      <section>
        <h2 className="mb-1 font-bold">{tr('账号与同步')}</h2>
        <p>{tr('登录时，TickTock 和账号认证服务处理账号及登录凭据。云端记录保存在相应账号下。确认上传后，所选本地档案的业务记录和任务附件会发送到页面显示的账号。')}</p>
      </section>
      <section>
        <h2 className="mb-1 font-bold">{tr('文件与提醒')}</h2>
        <p>{tr('选择导入备份或图片时，浏览器将选中的文件交给网页。开启提醒需要授予浏览器通知权限，可在设备设置中修改。')}</p>
      </section>
      <section>
        <h2 className="mb-1 font-bold">{tr('联系与删除')}</h2>
        <p>{tr('可管理任务和清空回收站。申请查阅、更正或删除账号和资料，请联系')}{' '}
          {feedbackEmail
            ? <a className="text-blue-500" href={'mailto:' + feedbackEmail}>{feedbackEmail}</a>
            : tr('本站管理员')}
          {tr('。为保护账号，我们可能需要核验身份。')}
        </p>
      </section>
      {!embedded && <Link className="mobile-primary privacy-return" to="/login">{tr('返回 TickTock')}</Link>}
    </main>
  );
}
