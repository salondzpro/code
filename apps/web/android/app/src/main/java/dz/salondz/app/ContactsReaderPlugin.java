package dz.salondz.app;

import android.Manifest;
import android.content.ContentResolver;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.ContactsContract;
import android.provider.Settings;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * « MES CONTACTS » (6 déc. 2026, demande du propriétaire, « comme Yassir ») : on demande
 * l'autorisation système, puis on reprend TOUT le répertoire du téléphone d'un seul coup.
 *
 * Greffon à NOUS (aucune dépendance npm), sur le modèle de `ReglagesNotificationsPlugin` : enregistré
 * dans `MainActivity` avant le démarrage du pont. La permission `READ_CONTACTS` est déclarée au
 * manifeste ; la demande à l'exécution passe par la mécanique de Capacitor (`requestPermissionForAlias`).
 * Il faut un nouveau binaire pour que ce code parte dans l'application.
 */
@CapacitorPlugin(
  name = "ContactsReader",
  permissions = { @Permission(strings = { Manifest.permission.READ_CONTACTS }, alias = "contacts") }
)
public class ContactsReaderPlugin extends Plugin {

  /** Demande l'autorisation si besoin, puis rend le répertoire. */
  @PluginMethod
  public void lire(PluginCall call) {
    if (getPermissionState("contacts") == PermissionState.GRANTED) {
      renvoyer(call);
    } else {
      requestPermissionForAlias("contacts", call, "apresPermission");
    }
  }

  @PermissionCallback
  private void apresPermission(PluginCall call) {
    if (getPermissionState("contacts") == PermissionState.GRANTED) {
      renvoyer(call);
    } else {
      call.reject("REFUSE");
    }
  }

  /** État de l'autorisation : `granted` | `denied` | `prompt` (lu par l'écran « Mes contacts »). */
  @PluginMethod
  public void etat(PluginCall call) {
    JSObject ret = new JSObject();
    ret.put("state", getPermissionState("contacts").toString());
    call.resolve(ret);
  }

  /** Ouvre la fiche de l'application dans les réglages (section Autorisations → Contacts). */
  @PluginMethod
  public void ouvrirReglages(PluginCall call) {
    Intent i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getContext().getPackageName()));
    i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
    boolean ouvert;
    try {
      getContext().startActivity(i);
      ouvert = true;
    } catch (Exception e) {
      ouvert = false;
    }
    JSObject ret = new JSObject();
    ret.put("ouvert", ouvert);
    call.resolve(ret);
  }

  private static class Fiche {
    String name;
    final List<String> phones = new ArrayList<>();
    final List<String> emails = new ArrayList<>();
  }

  private void renvoyer(PluginCall call) {
    Map<String, Fiche> par = new LinkedHashMap<>();
    ContentResolver cr = getContext().getContentResolver();
    try {
      // Numéros (la table porte aussi le nom affiché).
      Cursor tel = cr.query(
        ContactsContract.CommonDataKinds.Phone.CONTENT_URI,
        new String[] {
          ContactsContract.CommonDataKinds.Phone.CONTACT_ID,
          ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME,
          ContactsContract.CommonDataKinds.Phone.NUMBER
        },
        null, null,
        ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME + " ASC"
      );
      if (tel != null) {
        int iId = tel.getColumnIndex(ContactsContract.CommonDataKinds.Phone.CONTACT_ID);
        int iNom = tel.getColumnIndex(ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME);
        int iNum = tel.getColumnIndex(ContactsContract.CommonDataKinds.Phone.NUMBER);
        while (tel.moveToNext()) {
          String id = iId >= 0 ? tel.getString(iId) : null;
          if (id == null) continue;
          Fiche f = par.get(id);
          if (f == null) { f = new Fiche(); par.put(id, f); }
          if (f.name == null && iNom >= 0) f.name = tel.getString(iNom);
          String num = iNum >= 0 ? tel.getString(iNum) : null;
          if (num != null && !num.trim().isEmpty() && !f.phones.contains(num)) f.phones.add(num);
        }
        tel.close();
      }
      // E-mails.
      Cursor mail = cr.query(
        ContactsContract.CommonDataKinds.Email.CONTENT_URI,
        new String[] {
          ContactsContract.CommonDataKinds.Email.CONTACT_ID,
          ContactsContract.CommonDataKinds.Email.DISPLAY_NAME,
          ContactsContract.CommonDataKinds.Email.ADDRESS
        },
        null, null, null
      );
      if (mail != null) {
        int iId = mail.getColumnIndex(ContactsContract.CommonDataKinds.Email.CONTACT_ID);
        int iNom = mail.getColumnIndex(ContactsContract.CommonDataKinds.Email.DISPLAY_NAME);
        int iAdr = mail.getColumnIndex(ContactsContract.CommonDataKinds.Email.ADDRESS);
        while (mail.moveToNext()) {
          String id = iId >= 0 ? mail.getString(iId) : null;
          if (id == null) continue;
          Fiche f = par.get(id);
          if (f == null) { f = new Fiche(); par.put(id, f); }
          if (f.name == null && iNom >= 0) f.name = mail.getString(iNom);
          String adr = iAdr >= 0 ? mail.getString(iAdr) : null;
          if (adr != null && !adr.trim().isEmpty() && !f.emails.contains(adr)) f.emails.add(adr);
        }
        mail.close();
      }
    } catch (Exception e) {
      call.reject("LECTURE", e);
      return;
    }

    JSArray contacts = new JSArray();
    for (Fiche f : par.values()) {
      boolean sansNom = f.name == null || f.name.trim().isEmpty();
      if (sansNom && f.phones.isEmpty()) continue;
      JSArray phones = new JSArray();
      for (String p : f.phones) phones.put(p);
      JSArray emails = new JSArray();
      for (String em : f.emails) emails.put(em);
      JSObject o = new JSObject();
      o.put("name", sansNom ? "" : f.name);
      o.put("phones", phones);
      o.put("emails", emails);
      contacts.put(o);
    }
    JSObject ret = new JSObject();
    ret.put("contacts", contacts);
    call.resolve(ret);
  }
}
