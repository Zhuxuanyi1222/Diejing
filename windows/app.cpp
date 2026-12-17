// Copyright (c) 2026 Zhuxuanyi1222 and Diejing contributors. MIT License.
#define UNICODE
#define _UNICODE
#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#undef _WIN32_WINNT
#define _WIN32_WINNT 0x0A00
#include <windows.h>
#include <shellapi.h>
#include <shlobj.h>
#include <strsafe.h>
#include <WebView2.h>
#include "assets.h"

namespace {
constexpr wchar_t windowClass[] = L"Diejing.Workspace.Desktop";
constexpr wchar_t title[] = L"叠境 · 目标画布";
constexpr wchar_t host[] = L"app.diejing.invalid";
constexpr wchar_t home[] = L"https://app.diejing.invalid/index.html";
constexpr UINT aboutID = 0x1f00;
constexpr UINT failureMsg = WM_APP + 3;
HWND window;
ICoreWebView2Controller* controller;
ICoreWebView2* view;
wchar_t profile[MAX_PATH], site[MAX_PATH], loaderPath[MAX_PATH], licenses[MAX_PATH];

using Path = wchar_t[MAX_PATH];
bool combine(Path& out, const wchar_t* parent, const wchar_t* file) {
    return SUCCEEDED(StringCchPrintfW(out, MAX_PATH, L"%ls\\%ls", parent, file));
}

bool makeDirectory(const wchar_t* path) {
    if (CreateDirectoryW(path, nullptr)) return true;
    if (GetLastError() != ERROR_ALREADY_EXISTS) return false;
    DWORD a = GetFileAttributesW(path);
    return a != INVALID_FILE_ATTRIBUTES && (a & FILE_ATTRIBUTE_DIRECTORY) &&
           !(a & FILE_ATTRIBUTE_REPARSE_POINT);
}

// Each binary carries its own version of the resources. Never map the directory
// that holds the WebView profile. Compare existing files before reusing them.
bool installAsset(HINSTANCE instance, const Asset& asset, const wchar_t* dir) {
    HRSRC res = FindResourceW(instance, MAKEINTRESOURCEW(asset.id), RT_RCDATA);
    if (!res) return false;
    const DWORD len = SizeofResource(instance, res);
    HGLOBAL h = LoadResource(instance, res);
    const auto* bytes = static_cast<const BYTE*>(h ? LockResource(h) : nullptr);
    Path path, temp;
    if (!bytes || !len || !combine(path, dir, asset.name)) return false;
    HANDLE in = CreateFileW(path, GENERIC_READ, FILE_SHARE_READ, nullptr, OPEN_EXISTING,
                            FILE_FLAG_OPEN_REPARSE_POINT, nullptr);
    if (in != INVALID_HANDLE_VALUE) {
        BY_HANDLE_FILE_INFORMATION info{};
        bool same = GetFileInformationByHandle(in, &info) &&
            !(info.dwFileAttributes & FILE_ATTRIBUTE_REPARSE_POINT) &&
            !info.nFileSizeHigh && info.nFileSizeLow == len;
        BYTE buf[4096];
        for (DWORD i = 0; same && i < len; ) {
            DWORD n = len - i > sizeof(buf) ? DWORD(sizeof(buf)) : len - i, read = 0;
            same = ReadFile(in, buf, n, &read, nullptr) && read == n && !memcmp(buf, bytes + i, n);
            i += n;
        }
        CloseHandle(in);
        if (same) return true;
    }
    if (!GetTempFileNameW(dir, L"DJG", 0, temp)) return false;
    HANDLE file = CreateFileW(temp, GENERIC_WRITE, 0, nullptr, TRUNCATE_EXISTING,
                              FILE_ATTRIBUTE_NORMAL, nullptr);
    DWORD written = 0;
    bool ok = file != INVALID_HANDLE_VALUE &&
              WriteFile(file, bytes, len, &written, nullptr) && written == len;
    if (file != INVALID_HANDLE_VALUE) CloseHandle(file);
    if (ok && MoveFileExW(temp, path, MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH)) return true;
    DeleteFileW(temp);
    return false;
}

bool setupFiles(HINSTANCE instance) {
    Path local, root, base;
    if (FAILED(SHGetFolderPathW(nullptr, CSIDL_LOCAL_APPDATA | CSIDL_FLAG_CREATE,
                                nullptr, SHGFP_TYPE_CURRENT, local)) ||
        !combine(root, local, L"Diejing") || !makeDirectory(root) ||
        !combine(profile, root, L"Profile") || !makeDirectory(profile) ||
        !combine(base, root, bundle) || !makeDirectory(base) ||
        !combine(site, base, L"web") || !makeDirectory(site) ||
        !combine(licenses, base, L"Licenses.txt") ||
        !combine(loaderPath, base, L"WebView2Loader.dll")) return false;
    for (const auto& asset : assets) {
        if (!installAsset(instance, asset, asset.web ? site : base)) return false;
    }
    return true;
}

void resize() {
    if (!controller || !window || IsIconic(window)) return;
    RECT rect{};
    GetClientRect(window, &rect);
    controller->put_Bounds(rect);
}

void startupError(HRESULT code) {
    if (window) PostMessageW(window, failureMsg, 0, LPARAM(code));
}

// These COM callbacks are statically allocated and live until process exit.
template<class Interface, class Arg1, class Arg2>
struct Handler final : Interface {
    const wchar_t* iid;
    HRESULT (*fn)(Arg1, Arg2);
    Handler(const wchar_t* id, HRESULT (*callback)(Arg1, Arg2)) : iid(id), fn(callback) {}
    HRESULT STDMETHODCALLTYPE QueryInterface(REFIID wanted, void** out) override {
        if (!out) return E_POINTER;
        *out = nullptr;
        GUID id{};
        if (IsEqualIID(wanted, IID_IUnknown) ||
            (SUCCEEDED(IIDFromString(iid, &id)) && IsEqualIID(wanted, id))) {
            *out = static_cast<Interface*>(this);
            AddRef();
            return S_OK;
        }
        return E_NOINTERFACE;
    }
    ULONG STDMETHODCALLTYPE AddRef() override { return 2; }
    ULONG STDMETHODCALLTYPE Release() override { return 1; }
    HRESULT STDMETHODCALLTYPE Invoke(Arg1 one, Arg2 two) override { return fn(one, two); }
};

Handler<ICoreWebView2NavigationStartingEventHandler, ICoreWebView2*, ICoreWebView2NavigationStartingEventArgs*>
onNavigate(L"{9adbe429-f36d-432b-9ddc-f8881fbd76e3}",
    [](ICoreWebView2*, ICoreWebView2NavigationStartingEventArgs* args) -> HRESULT {
        LPWSTR uri = nullptr;
        args->get_Uri(&uri);
        if (!uri || wcscmp(uri, home) != 0) args->put_Cancel(TRUE);
        CoTaskMemFree(uri);
        return S_OK;
    });

Handler<ICoreWebView2NewWindowRequestedEventHandler, ICoreWebView2*, ICoreWebView2NewWindowRequestedEventArgs*>
onExternal(L"{d4c185fe-c81c-4989-97af-2d3fa7ab5651}",
    [](ICoreWebView2*, ICoreWebView2NewWindowRequestedEventArgs* args) -> HRESULT {
        BOOL user = FALSE;
        LPWSTR uri = nullptr;
        args->put_Handled(TRUE);
        args->get_IsUserInitiated(&user);
        if (user && SUCCEEDED(args->get_Uri(&uri)) && uri &&
            (!_wcsnicmp(uri, L"https://", 8) || !_wcsnicmp(uri, L"http://", 7)))
            ShellExecuteW(window, L"open", uri, nullptr, nullptr, SW_SHOWNORMAL);
        CoTaskMemFree(uri);
        return S_OK;
    });

Handler<ICoreWebView2PermissionRequestedEventHandler, ICoreWebView2*, ICoreWebView2PermissionRequestedEventArgs*>
onPermission(L"{15e1c6a3-c72a-4df3-91d7-d097fbec6bfd}",
    [](ICoreWebView2*, ICoreWebView2PermissionRequestedEventArgs* args) -> HRESULT {
        return args->put_State(COREWEBVIEW2_PERMISSION_STATE_DENY);
    });

HRESULT configure(ICoreWebView2Controller* created) {
    controller = created;
    controller->AddRef();
    HRESULT hr = controller->get_CoreWebView2(&view);
    if (FAILED(hr) || !view) return FAILED(hr) ? hr : E_FAIL;
    ICoreWebView2Settings* settings = nullptr;
    if (SUCCEEDED(view->get_Settings(&settings)) && settings) {
        settings->put_AreDefaultContextMenusEnabled(FALSE);
        settings->put_IsZoomControlEnabled(FALSE);
        settings->put_IsStatusBarEnabled(FALSE);
        settings->put_IsWebMessageEnabled(FALSE);
        settings->put_AreHostObjectsAllowed(FALSE);
        settings->Release();
    }
    GUID id{};
    ICoreWebView2_3* mapping = nullptr;
    hr = IIDFromString(L"{A0D6DF20-3B92-416D-AA0C-437A9C727857}", &id);
    if (FAILED(hr)) return hr;
    hr = view->QueryInterface(id, reinterpret_cast<void**>(&mapping));
    if (FAILED(hr)) return hr;
    hr = mapping->SetVirtualHostNameToFolderMapping(host, site, COREWEBVIEW2_HOST_RESOURCE_ACCESS_KIND_DENY);
    mapping->Release();
    if (FAILED(hr)) return hr;
    EventRegistrationToken token{};
    if (FAILED(hr = view->add_NewWindowRequested(&onExternal, &token)) ||
        FAILED(hr = view->add_NavigationStarting(&onNavigate, &token)) ||
        FAILED(hr = view->add_PermissionRequested(&onPermission, &token))) return hr;
    resize();
    controller->put_IsVisible(TRUE);
    controller->MoveFocus(COREWEBVIEW2_MOVE_FOCUS_REASON_PROGRAMMATIC);
    return view->Navigate(home);
}

Handler<ICoreWebView2CreateCoreWebView2ControllerCompletedHandler, HRESULT, ICoreWebView2Controller*>
onController(L"{6c4819f3-c9b7-4260-8127-c9f5bde7f68c}",
    [](HRESULT result, ICoreWebView2Controller* created) -> HRESULT {
        if (!window) return S_OK;
        HRESULT hr = FAILED(result) ? result : created ? configure(created) : E_FAIL;
        if (FAILED(hr)) startupError(hr);
        return S_OK;
    });

Handler<ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler, HRESULT, ICoreWebView2Environment*>
onEnvironment(L"{4e8a3389-c9d8-4bd2-b6b5-124fee6cc14d}",
    [](HRESULT result, ICoreWebView2Environment* env) -> HRESULT {
        if (!window) return S_OK;
        HRESULT hr = FAILED(result) ? result : env ? env->CreateCoreWebView2Controller(window, &onController) : E_FAIL;
        if (FAILED(hr)) startupError(hr);
        return S_OK;
    });


// Ask the dynamic compositor for a faster clock while this window
// is active. Static refresh displays retain the user's current mode.
using BoostClock = HRESULT (WINAPI*)(BOOL);
HMODULE composition;
BoostClock boostClock;
bool boosted;
void preferFastFrames(bool enabled) {
    if (!boostClock || boosted == enabled) return;
    if (SUCCEEDED(boostClock(enabled ? TRUE : FALSE))) boosted = enabled;
}

LRESULT CALLBACK windowProc(HWND hwnd, UINT msg, WPARAM wp, LPARAM lp) {
    switch (msg) {
    case WM_SYSCOMMAND:
        if ((wp & 0xfff0) == aboutID) {
            ShellExecuteW(hwnd, L"open", licenses, nullptr, nullptr, SW_SHOWNORMAL);
            return 0;
        }
        break;
    case WM_ACTIVATE:
        preferFastFrames(LOWORD(wp) != WA_INACTIVE && !HIWORD(wp));
        break;
    case WM_SIZE:
        preferFastFrames(wp != SIZE_MINIMIZED && GetForegroundWindow() == hwnd);
        if (controller) controller->put_IsVisible(wp != SIZE_MINIMIZED);
        resize();
        return 0;
    case WM_MOVE:
        if (controller) controller->NotifyParentWindowPositionChanged();
        return 0;
    case WM_DPICHANGED: {
        auto* r = reinterpret_cast<RECT*>(lp);
        SetWindowPos(hwnd, nullptr, r->left, r->top, r->right - r->left, r->bottom - r->top,
                     SWP_NOZORDER | SWP_NOACTIVATE);
        return 0;
    }
    case WM_SETFOCUS:
        if (controller) controller->MoveFocus(COREWEBVIEW2_MOVE_FOCUS_REASON_PROGRAMMATIC);
        return 0;
    case WM_GETMINMAXINFO:
        reinterpret_cast<MINMAXINFO*>(lp)->ptMinTrackSize = {420, 420};
        return 0;
    case failureMsg: {
        wchar_t error[320];
        StringCchPrintfW(error, 320,
            L"叠境未能启动。请确认已安装 Microsoft Edge WebView2 运行时，并且本机应用数据目录可写。"
            L"\n\n错误代码 0x%08lX\n是否打开微软官方下载页？", static_cast<DWORD>(lp));
        if (MessageBoxW(hwnd, error, title, MB_ICONWARNING | MB_YESNO | MB_DEFBUTTON2) == IDYES)
            ShellExecuteW(hwnd, L"open", L"https://developer.microsoft.com/microsoft-edge/webview2/",
                          nullptr, nullptr, SW_SHOWNORMAL);
        DestroyWindow(hwnd);
        return 0;
    }
    case WM_DESTROY:
        preferFastFrames(false);
        window = nullptr;
        if (controller) controller->Close();
        if (view) { view->Release(); view = nullptr; }
        if (controller) { controller->Release(); controller = nullptr; }
        PostQuitMessage(0);
        return 0;
    }
    return DefWindowProcW(hwnd, msg, wp, lp);
}

int launch(HINSTANCE instance, int show) {
    if (!setupFiles(instance)) {
        MessageBoxW(nullptr, L"无法写入本机应用目录。请检查存储空间和目录权限。", title, MB_ICONERROR);
        return 1;
    }
    WNDCLASSEXW wc{};
    wc.cbSize = sizeof(wc);
    wc.hInstance = instance;
    wc.lpfnWndProc = windowProc;
    wc.hCursor = LoadCursorW(nullptr, IDC_ARROW);
    wc.hIcon = LoadIconW(instance, MAKEINTRESOURCEW(101));
    wc.hIconSm = wc.hIcon;
    wc.hbrBackground = reinterpret_cast<HBRUSH>(COLOR_WINDOW + 1);
    wc.lpszClassName = windowClass;
    if (!RegisterClassExW(&wc)) return 1;
    RECT area{};
    SystemParametersInfoW(SPI_GETWORKAREA, 0, &area, 0);
    int w = area.right - area.left, h = area.bottom - area.top;
    const int width = w > 1500 ? 1340 : w * 9 / 10;
    const int height = h > 1000 ? 900 : h * 9 / 10;
    window = CreateWindowExW(0, windowClass, title, WS_OVERLAPPEDWINDOW | WS_CLIPCHILDREN,
        area.left + (w - width) / 2, area.top + (h - height) / 2, width, height, nullptr, nullptr, instance, nullptr);
    if (!window) return 1;
    HMENU menu = GetSystemMenu(window, FALSE);
    AppendMenuW(menu, MF_SEPARATOR, 0, nullptr);
    AppendMenuW(menu, MF_STRING, aboutID, L"叠境 1.0.4 · 开源许可");
    composition = LoadLibraryExW(L"dcomp.dll", nullptr, LOAD_LIBRARY_SEARCH_SYSTEM32);
    if (composition) boostClock = reinterpret_cast<BoostClock>(
        GetProcAddress(composition, "DCompositionBoostCompositorClock"));
    ShowWindow(window, show);
    UpdateWindow(window);
    HMODULE loader = LoadLibraryExW(loaderPath, nullptr,
        LOAD_LIBRARY_SEARCH_DLL_LOAD_DIR | LOAD_LIBRARY_SEARCH_SYSTEM32);
    using CreateFn = decltype(&CreateCoreWebView2EnvironmentWithOptions);
    auto create = loader ? reinterpret_cast<CreateFn>(
        GetProcAddress(loader, "CreateCoreWebView2EnvironmentWithOptions")) : nullptr;
    HRESULT result = create ? create(nullptr, profile, nullptr, &onEnvironment) : HRESULT_FROM_WIN32(GetLastError());
    if (!create || FAILED(result)) startupError(result);
    MSG msg{};
    while (GetMessageW(&msg, nullptr, 0, 0) > 0) {
        TranslateMessage(&msg);
        DispatchMessageW(&msg);
    }
    return int(msg.wParam);
}
} // namespace

int WINAPI wWinMain(HINSTANCE instance, HINSTANCE, LPWSTR, int show) {
    HANDLE mutex = CreateMutexW(nullptr, FALSE, L"Local\\Diejing.Desktop.SingleInstance");
    if (mutex && GetLastError() == ERROR_ALREADY_EXISTS) {
        HWND first = FindWindowW(windowClass, nullptr);
        if (first) {
            if (IsIconic(first)) ShowWindow(first, SW_RESTORE);
            SetForegroundWindow(first);
        }
        CloseHandle(mutex);
        return 0;
    }
    SetDefaultDllDirectories(LOAD_LIBRARY_SEARCH_SYSTEM32 | LOAD_LIBRARY_SEARCH_USER_DIRS);
    if (FAILED(OleInitialize(nullptr))) return 1;
    int code = launch(instance, show);
    preferFastFrames(false);
    if (composition) FreeLibrary(composition);
    OleUninitialize();
    if (mutex) CloseHandle(mutex);
    return code;
}

